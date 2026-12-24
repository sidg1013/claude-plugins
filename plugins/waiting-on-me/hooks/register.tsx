import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Waiting } from '../types'

const list = atom({ plugin: 'waiting-on-me', key: 'list' } as const, [], { shape: 'waiting-1' })
const source = atom({ plugin: 'waiting-on-me', key: 'source' } as const, 'computer')
const isOpen = atom({ plugin: 'waiting-on-me', key: 'isOpen' } as const, false)
// What names this chat in another chat's strip, where the app has no list.
const firstAsk = atom({ plugin: 'waiting-on-me', key: 'firstAsk' } as const, '')

const ACCENT = '#d97757'
const SERVER = 'claude-code-remote'
const TOOL = 'list_sessions'
const LIMIT = 100
const EVERY_MS = 3 * 60 * 1000
const DAY_MS = 86400000
const KEEP_DAYS = 60
const MAX_SHOWN = 5
const MINE = 'chat:'
const DONE = 'done-v1'
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const HUMAN_ORIGINS = ['composer', 'bridge', 'sdk', 'unclassified']

const oneLine = (s: string, max: number): string => {
  const t = s.replace(/\s+/g, ' ').trim()

  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t
}

const dayOf = (ms: number): string => {
  const d = new Date(ms)

  return `${MONTHS[d.getMonth()]} ${d.getDate()}`
}

/** The part of a session's id that is the same under every spelling of it (`session_…`, `cse_…`). */
const bare = (id: string): string => id.replace(/^[a-z]+_/, '')

type Row = {
  id?: unknown
  title?: unknown
  session_status?: unknown
  status_bucket?: unknown
  updated_at?: unknown
  post_turn_summary?: { needs_action?: unknown } | null
}

/** The rows of the app's answer. Its JSON can have words before and after it. */
export function rowsOf(text: string): Row[] | undefined {
  const start = text.indexOf('{')
  let depth = 0
  let isQuoted = false
  for (let i = start; i >= 0 && i < text.length; i++) {
    const c = text[i]
    if (isQuoted) {
      if (c === '\\') i++
      else if (c === '"') isQuoted = false
    } else if (c === '"') isQuoted = true
    else if (c === '{') depth++
    else if (c === '}' && --depth === 0) {
      try {
        const o = JSON.parse(text.slice(start, i + 1)) as { ccr?: { data?: unknown }; data?: unknown }
        const rows = o.ccr?.data ?? o.data

        return Array.isArray(rows) ? (rows as Row[]) : undefined
      } catch {
        return undefined
      }
    }
  }

  return undefined
}

/** The chats that wait on the person, this one left out. */
export function waitingIn(rows: Row[], self: string): Waiting[] {
  const out: Waiting[] = []
  for (const r of rows) {
    const id = typeof r?.id === 'string' ? r.id : ''
    if (!/^[a-z]+_[A-Za-z0-9]+$/.test(id) || bare(id) === bare(self)) continue
    if (!String(r.status_bucket ?? '').endsWith('BLOCKED')) continue
    if (String(r.session_status ?? '').endsWith('ARCHIVED')) continue
    const ask = r.post_turn_summary?.needs_action
    out.push({
      id,
      title: oneLine(typeof r.title === 'string' && r.title ? r.title : 'A chat with no name', 60),
      ask: oneLine(typeof ask === 'string' ? ask : '', 200),
      at: Date.parse(String(r.updated_at ?? '')) || 0,
      url: `https://claude.ai/code/session_${bare(id)}`,
    })
  }

  return out
}

/** The question an answer ends on; '' when it doesn't end on one. */
export function questionIn(answer: string): string {
  const parts = answer.trim().split(/\n\s*\n/)
  // Choices listed under a question belong to it.
  while (parts.length > 1 && parts[parts.length - 1]!.split('\n').every(l => /^\s*([-*•]|\w{1,2}[.)])\s/.test(l))) parts.pop()
  const end = (parts.pop() ?? '').replace(/[*_`#>]/g, '').trim()
  const at = end.lastIndexOf('?')
  // A word or two may follow the question; a whole explanation means it was not left open.
  if (at < 0 || end.length - at > 160) return ''
  const ask = end.slice(0, at + 1).split(/(?<=[.!?:])\s+|\n/).pop() ?? ''

  return ask.length > 3 ? oneLine(ask, 200) : ''
}

/** Asks the app for the account's chats; undefined where this chat can't. */
async function fromAccount($: EngineInterface, isAsked: boolean): Promise<Waiting[] | undefined> {
  const self = (await $.env.get('CLAUDE_CODE_REMOTE_SESSION_ID')) ?? ''
  const name = `mcp__${SERVER}__${TOOL}`
  let text = ''
  try {
    const r = await $.mcp.call(SERVER, TOOL, { limit: LIMIT })
    if (!r.isError) text = r.content.map(b => ('text' in b && typeof b.text === 'string' ? b.text : '')).join('')
  } catch {
    // The second way in goes through every hook on tools, so it is taken only when the person asked.
    if (isAsked && (await $.tool.list()).some(t => t.name === name)) {
      text = (await $.tool.call({ tool: name, limit: LIMIT } as never).catch(() => undefined))?.text ?? ''
    }
  }
  const rows = text ? rowsOf(text) : undefined

  return rows ? waitingIn(rows, self) : undefined
}

/** The other chats of this computer that ended on a question. */
async function fromComputer($: EngineInterface, now: number): Promise<Waiting[]> {
  const self = await $.session.id()
  const out: Waiting[] = []
  for (const key of await $.store.keys()) {
    if (!key.startsWith(MINE)) continue
    const w = (await $.store.get(key)) as Waiting | undefined
    if (!w || typeof w.at !== 'number' || now - w.at > KEEP_DAYS * DAY_MS) await $.store.delete(key)
    else if (w.id !== self) out.push(w)
  }

  return out
}

/** Reads the list again. `isAsked` when the person asked for it. */
async function refresh($: EngineInterface, isAsked: boolean): Promise<void> {
  const now = await $.clock.now()
  const account = await fromAccount($, isAsked).catch(() => undefined)
  const found = account ?? (await fromComputer($, now))
  const done = ((await $.store.get(DONE)) ?? {}) as Record<string, number>
  // One that was put away comes back once its chat has moved on.
  const left = found.filter(w => !(done[w.id] !== undefined && done[w.id]! >= w.at)).sort((a, b) => b.at - a.at)
  await update($, source, () => (account ? 'account' : 'computer'))
  await update($, list, () => left)
}

async function putAway($: EngineInterface, w: Waiting): Promise<void> {
  const done = ((await $.store.get(DONE)) ?? {}) as Record<string, number>
  const kept = Object.entries({ ...done, [w.id]: w.at }).slice(-200)
  await $.store.set(DONE, Object.fromEntries(kept))
  await update($, list, l => l.filter(x => x.id !== w.id))
}

/** Tells this computer's other chats that this one waits, or no longer does. */
async function tell($: EngineInterface, ask: string): Promise<void> {
  // A cloud chat is on the account's list already.
  if ((await $.env.get('CLAUDE_CODE_REMOTE')) === 'true') return
  const id = await $.session.id()
  if (!ask) return $.store.delete(MINE + id)
  const folder = (await $.session.root()).split(/[\\/]/).filter(Boolean).pop() ?? ''
  const title = (await read($, firstAsk)) || folder || 'A chat with no name'
  const mine: Waiting = { id, title: oneLine(folder ? `${title} (${folder})` : title, 60), ask, at: await $.clock.now(), url: '' }
  await $.store.set(MINE + id, mine)
}

const plain = (text: string) => ({ text, isTextDisplayOnly: true as const })

export const register: Register = (on, options) => {
  const maxDays = Number(options.maxDays) > 0 ? Number(options.maxDays) : 14

  on('session.start', async ($, e, next) => {
    try {
      await $.command.register({
        name: 'waiting',
        description: 'List your other chats that need your answer',
        argumentHint: '[all | done number]',
      })
    } catch {
      // Already taken: the strip still works.
    }
    // The chat doesn't wait for the list: it comes a moment later, then every few minutes.
    $.clock.after(1000, () => refresh($, false))
    $.clock.every(EVERY_MS, () => refresh($, false))

    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    const text = e.text.trim()
    if (HUMAN_ORIGINS.includes(e.origin.kind) && text && !text.startsWith('/')) {
      await update($, firstAsk, f => f || oneLine(text, 40))
    }

    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) await tell($, '')

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    if (e.agentId === undefined) {
      await tell($, e.reason === 'answer' ? questionIn(e.answer) : '')
      $.clock.after(500, () => refresh($, false))
    }

    return r
  })

  on('session.state', async ($, e, next) => {
    if (e.status === 'waiting') await tell($, 'It needs your OK to go on.')

    return next(e)
  })

  on('command.run', { command: 'waiting' }, async ($, e) => {
    const now = await $.clock.now()
    const [word = '', n = ''] = e.args.trim().split(/\s+/)
    if (word !== 'done') await refresh($, true)
    const all = await read($, list)
    const recent = all.filter(w => now - w.at <= maxDays * DAY_MS)
    if (word === 'done') {
      const w = all[Number(n) - 1]
      if (!w) return plain('Give the number from the list, like /waiting done 2.')
      await putAway($, w)

      return plain(`Put away "${w.title}". It comes back if that chat asks for something new.`)
    }
    const shown = word === 'all' ? all : recent
    const older = all.length - shown.length
    const isCloud = (await $.env.get('CLAUDE_CODE_REMOTE')) === 'true'
    if (isCloud && (await read($, source)) !== 'account') return plain("The list of your chats couldn't be read just now. Try /waiting again in a minute.")
    const note = isCloud ? '' : '\n\nThis covers the chats on this computer. Cloud chats show in a cloud chat.'
    const more = older > 0 ? `\n\n${older} older: /waiting all` : ''
    if (shown.length === 0) return plain(`No other chat needs you right now.${more}${note}`)
    const lines = shown.map(
      (w, i) => `${i + 1}. ${w.title}, ${dayOf(w.at)}${w.ask ? `\n   ${w.ask}` : ''}${w.url ? `\n   ${w.url}` : ''}`,
    )

    return plain(`${shown.length === 1 ? '1 chat needs' : `${shown.length} chats need`} you\n\n${lines.join('\n')}${more}${note}`)
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const now = await $.clock.now()
    const recent = (await read($, list)).filter(w => now - w.at <= maxDays * DAY_MS)
    const open = await read($, isOpen)
    if (recent.length === 0) return next(e)
    const { Box, Button, Link, Text } = $.ui.resolve(e)
    const room = Math.max(20, e.props.bodyColumns)
    const head = recent.length === 1 ? '1 chat needs you' : `${recent.length} chats need you`
    const names = oneLine(recent.map(w => w.title).join(' · '), Math.max(10, room - head.length - 14))

    return (
      <Box flexDirection="column">
        <Box columnGap={1}>
          <Text color={ACCENT} bold>
            {head}
          </Text>
          {open ? null : <Text dimColor>{names}</Text>}
          <Button key="open" label={open ? 'Hide' : 'Show'} onPress={() => update($, isOpen, o => !o)} />
        </Box>
        {open
          ? recent.slice(0, MAX_SHOWN).map((w, i) => (
              <Box key={`row-${w.id}`} columnGap={1}>
                <Text dimColor>{i + 1}.</Text>
                {w.url ? <Link href={w.url} label={w.title} /> : <Text bold>{w.title}</Text>}
                <Text dimColor>
                  {dayOf(w.at)} {oneLine(w.ask, Math.max(10, room - w.title.length - 20))}
                </Text>
                <Button key={`done-${w.id}`} label="Done" plain onPress={() => putAway($, w)} />
              </Box>
            ))
          : null}
        {open && recent.length > MAX_SHOWN ? <Text dimColor>And {recent.length - MAX_SHOWN} more: /waiting</Text> : null}
      </Box>
    )
  })
}
