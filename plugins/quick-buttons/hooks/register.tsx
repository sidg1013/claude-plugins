import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Quick } from '../types'

const buttons = atom({ plugin: 'quick-buttons', key: 'buttons' } as const, [], { shape: 'buttons-1' })

const SAVED = 'buttons-v1'
const MAX = 8

/** Buttons out of whatever a file or the store held; anything else is left out. */
export function clean(v: unknown): Quick[] {
  if (!Array.isArray(v)) return []
  const out: Quick[] = []
  for (const x of v as Partial<Quick>[]) {
    if (typeof x?.label !== 'string' || typeof x.say !== 'string') continue
    const label = x.label.trim().slice(0, 24)
    const say = x.say.trim()
    if (label && say && !out.some(b => b.label === label)) out.push({ label, say })
  }

  return out.slice(0, MAX)
}

/** The buttons that come with the mod: buttons.json, beside this folder. */
async function shipped($: EngineInterface): Promise<Quick[]> {
  try {
    return clean(JSON.parse(await $.fs.read(`${$.plugin.root}/buttons.json`)))
  } catch {
    return []
  }
}

async function load($: EngineInterface): Promise<void> {
  const mine = clean(await $.store.get(SAVED))
  const list = mine.length > 0 ? mine : await shipped($)
  await update($, buttons, () => list)
}

async function save($: EngineInterface, list: Quick[]): Promise<void> {
  await $.store.set(SAVED, list)
  await update($, buttons, () => list)
}

/** Sends a button's message as the person's own. */
async function send($: EngineInterface, say: string): Promise<void> {
  // A command may not submit while it runs, so the message goes out just after.
  await $.clock.after(50, async () => {
    const r = await $.prompt.submit({ text: say, asUser: true }).catch(() => ({ drop: 'refused' }))
    if (r.drop !== undefined) $.ui.toast("That didn't send. Type any message first, then try again.")
  })
}

const listed = (list: Quick[]): string =>
  `${list.map((b, i) => `${i + 1}. ${b.label}: ${b.say}`).join('\n')}

Send one: /quick 1
Add one: /quick add Name: what to say
Remove one: /quick remove 1
Go back to the first set: /quick reset`

const plain = (text: string) => ({ text, isTextDisplayOnly: true as const })

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await load($)
    try {
      await $.command.register({
        name: 'quick',
        description: 'Quick buttons: send one by number, or add and remove them',
        argumentHint: '[number | add Name: what to say | remove number | reset]',
      })
    } catch {
      // Already taken: the buttons still work.
    }

    return next(e)
  })

  // /clear, /resume and /branch empty the session's state: fill it again, at
  // once where that is heard, and otherwise with the next message.
  on('classic.SessionStart', { source: ['clear', 'resume', 'fork'] }, async ($, e, next) => {
    await load($)

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if ((await read($, buttons)).length === 0) await load($)

    return next(e)
  })

  on('command.run', { command: 'quick' }, async ($, e) => {
    if ((await read($, buttons)).length === 0) await load($)
    const list = await read($, buttons)
    const args = e.args.trim()
    const [word = '', ...others] = args.split(/\s+/)
    const rest = others.join(' ')
    const at = (s: string): number =>
      /^\d+$/.test(s) ? Number(s) - 1 : list.findIndex(b => b.label.toLowerCase() === s.toLowerCase())
    const isCloud = (await $.env.get('CLAUDE_CODE_REMOTE')) === 'true'
    const where = isCloud
      ? 'It stays in this chat only. To have it in every chat, ask Claude to put it in plugins/quick-buttons/buttons.json in your claude-plugins project.'
      : 'It stays on this computer.'

    if (!args) return plain(listed(list))
    if (word === 'add') {
      const cut = args.slice(3).indexOf(':')
      const [made] = clean([{ label: args.slice(3, 3 + cut), say: args.slice(4 + cut) }])
      if (cut < 0 || !made) return plain('Write it like this: /quick add Name: what to say')
      const kept = list.filter(b => b.label !== made.label)
      if (kept.length >= MAX) return plain(`There's room for ${MAX} buttons. Remove one first, like /quick remove 1.`)
      await save($, [...kept, made])

      return plain(`Added "${made.label}". ${where}`)
    }
    if (word === 'remove') {
      const gone = list[at(rest)]
      if (!gone) return plain(`I don't see that one.\n\n${listed(list)}`)
      if (list.length === 1) return plain('That is the last button, so it stays. Add another one first.')
      await save($, list.filter(b => b !== gone))

      return plain(`Removed "${gone.label}". ${where}`)
    }
    if (word === 'reset') {
      await $.store.delete(SAVED)
      await load($)

      return plain('Your quick buttons are back to the first set.')
    }
    const pick = list[at(args)]
    if (!pick) return plain(`I don't see that one.\n\n${listed(list)}`)
    await send($, pick.say)

    return plain(`Sending "${pick.label}".`)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const list = await read($, buttons)
    // While Claude works the row makes room for what it is doing.
    if (e.props.hasSurvey || e.props.isWorking || list.length === 0) return next(e)
    const { Box, Button } = $.ui.resolve(e)

    return (
      <Box columnGap={1} flexWrap="wrap">
        {list.map((b, i) => (
          <Button key={`quick-${i}`} label={b.label} onPress={() => send($, b.say)} />
        ))}
      </Box>
    )
  })
}
