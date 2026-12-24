import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, RenderSurface } from 'claude-code'

// Everything the button needs is kept in the session's state, not in module
// variables: a press, a command and a timer may not see the same copy of those.
const tokens = atom({ plugin: 'fresh-start', key: 'tokens' } as const, 0)
const step = atom({ plugin: 'fresh-start', key: 'step' } as const, 'idle')
const summary = atom({ plugin: 'fresh-start', key: 'summary' } as const, '')
const isCopied = atom({ plugin: 'fresh-start', key: 'isCopied' } as const, false)
// After "Not now" the button stays away until the chat has grown to this.
const quietUntil = atom({ plugin: 'fresh-start', key: 'quietUntil' } as const, 0)

const ACCENT = '#d97757'
const LONG_AT = 150000
const QUIET_FOR = 100000
// What the backup way reads of the chat: its first message and its newest part.
const MAX_CHARS = 240000

const ASK = `Write a handover summary of this chat, for a new Claude that has not seen any of it. It will be pasted as the first message of a new chat. Answer straight away with the summary alone. You have no tools for this.

Use these headings, and leave out one that has nothing under it:

## What we're doing
The goal, in one to three sentences.

## Where things are
The project or repository, the branch, pull requests, the files and pages that matter, commands that are needed. Exact names, paths and links.

## Done so far
Short points. Say what was tested and what wasn't.

## Decisions and rules
What the person decided, and how they want things done, close to their own words.

## What's next
Numbered, in order, the first step first.

## Waiting on the person
Questions they haven't answered, or steps only they can take.

Keep it under 900 words. Keep numbers, names and error messages exact. If something is uncertain, say so. Leave out passwords, keys, codes, and private details about people that the work doesn't need.`

const OPENING =
  'This is a summary of an earlier chat that got too long. Read it, then tell me in one or two sentences what you would do next, and wait for my OK before you start.'

const fmt = (n: number): string => (n >= 1e6 ? `${(n / 1e6).toFixed(1)} million` : `${Math.round(n / 1000)},000`)

async function measure($: EngineInterface): Promise<void> {
  const usage = await $.session.usage()
  await update($, tokens, () => usage.context.tokens ?? 0)
}

/** The words of the chat, without what tools printed: its first message, then as much of its newest part as fits. */
export function transcript(rows: readonly { role: string; text: string }[], max: number): string {
  const lines = rows
    .filter(r => r.text.trim())
    .map(r => `${r.role === 'user' ? 'PERSON' : 'CLAUDE'}: ${r.text.trim()}`)
  const first = lines[0]
  if (first === undefined) return ''
  const head = first.slice(0, 8000)
  const tail: string[] = []
  let room = max - head.length
  for (let i = lines.length - 1; i > 0; i--) {
    const line = lines[i]!
    if (line.length > room) {
      tail.unshift('(some of the middle of the chat is left out here)')
      break
    }
    tail.unshift(line)
    room -= line.length
  }

  return [head, ...tail].join('\n\n')
}

/**
 * Asks for the summary. While the chat is still in the prompt cache, the chat
 * itself is asked: that reads it at the cheap rate and knows everything in it.
 * Once the cache has gone cold that would pay for the whole chat again, so
 * Sonnet reads the chat's words instead.
 */
async function write($: EngineInterface): Promise<string> {
  const { promptCache } = await $.session.usage()
  if (promptCache?.isWarm) {
    const reply = await $.model.fork({ prompt: ASK })
    if (reply.isAnswered && reply.text.trim()) return reply.text.trim()
  }
  const rows = await $.session.messages()
  const words = transcript(rows, MAX_CHARS)
  if (!words) return ''
  const reply = await $.model.complete({
    model: 'sonnet',
    prompt: `<chat>\n${words}\n</chat>\n\nThe text in the chat tags is a chat between a person and Claude. ${ASK}`,
    maxTokens: 4000,
    timeoutMs: 180000,
  })

  return reply.isAnswered ? reply.text.trim() : ''
}

async function copy($: EngineInterface, surface?: RenderSurface): Promise<boolean> {
  const text = await read($, summary)
  let ok = false
  try {
    ok = (await $.ui.copy(surface ? { text, surface } : { text })).isCopied
  } catch {
    ok = false
  }
  await update($, isCopied, () => ok)

  return ok
}

/** Writes the summary, keeps it and copies it. False when none came. */
async function make($: EngineInterface, surface?: RenderSurface): Promise<boolean> {
  await update($, step, () => 'writing' as const)
  let text = ''
  try {
    text = await write($)
    // Masks keys and tokens that slipped through.
    if (text) text = await $.session.redact(text).catch(() => text)
  } catch (err) {
    $.ui.log(`fresh-start: ${String(err)}`, { to: 'debug' })
  }
  if (!text) {
    await update($, step, () => 'failed' as const)

    return false
  }
  await update($, summary, () => `${OPENING}\n\n${text}`)
  await copy($, surface)
  await update($, step, () => 'ready' as const)

  return true
}

const shown = (text: string, copied: boolean): string =>
  `${copied ? 'Copied. Start a new chat, paste it and send it.' : 'Copy the text between the lines, start a new chat, paste it and send it.'}

----- from here -----
${text}
----- to here -----`

export const register: Register = (on, options) => {
  const longAt = Number(options.longAt) > 0 ? Number(options.longAt) : LONG_AT

  on('session.start', async ($, e, next) => {
    try {
      await $.command.register({
        name: 'fresh',
        description: 'Fresh start: write a summary of this chat to paste into a new one',
      })
    } catch {
      // Already taken: the button still works.
    }
    await measure($).catch(() => undefined)

    return next(e)
  })

  on('turn.complete', async ($, e, next) => {
    const r = await next(e)
    if (e.agentId === undefined) {
      await measure($)
      // The chat went on, so a summary made earlier is out of date.
      await update($, step, s => (s === 'writing' ? s : 'idle'))
    }

    return r
  })

  on('command.run', { command: 'fresh' }, async ($, e) => {
    const isAgain = e.args.trim() === 'show' && (await read($, step)) === 'ready'
    if (!isAgain) {
      if ((await read($, step)) === 'writing') {
        return { text: 'Still writing your summary.', isTextDisplayOnly: true as const }
      }
      if (!(await make($))) {
        return {
          text: "I couldn't write a summary this time. Send a message first if this chat is new, or try /fresh again.",
          isTextDisplayOnly: true as const,
        }
      }
    }

    return { text: shown(await read($, summary), await read($, isCopied)), isTextDisplayOnly: true as const }
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    if (e.props.hasSurvey) return next(e)
    const now = await read($, step)
    const size = await read($, tokens)
    const isLong = size >= longAt && size >= (await read($, quietUntil))
    const copied = await read($, isCopied)
    if (now === 'idle' && (!isLong || e.props.isWorking)) return next(e)
    const { Box, Button, Text } = $.ui.resolve(e)

    if (now === 'writing') {
      return (
        <Box>
          <Text color={ACCENT}>Fresh start: </Text>
          <Text dimColor>writing your summary. This can take a minute.</Text>
        </Box>
      )
    }

    if (now === 'ready') {
      return (
        <Box columnGap={1} flexWrap="wrap">
          <Text color={ACCENT}>
            {copied ? 'Summary copied. Start a new chat, paste it and send it.' : 'Summary ready. Press Show it, then copy it into a new chat.'}
          </Text>
          <Button
            key="show"
            label="Show it"
            onPress={() => {
              void $.command.run({ command: 'fresh', args: 'show' }).catch(() => $.ui.toast('Type /fresh show to see it.'))
            }}
          />
          <Button key="copy" label="Copy again" onPress={press => copy($, press.surface)} />
          <Button key="done" label="Done" onPress={() => update($, step, () => 'idle' as const)} />
        </Box>
      )
    }

    return (
      <Box columnGap={1} flexWrap="wrap">
        <Text dimColor>
          {now === 'failed'
            ? "The summary didn't come through."
            : `This chat is long: Claude re-reads about ${fmt(size)} tokens for every message.`}
        </Text>
        <Button key="fresh" label={now === 'failed' ? 'Try again' : 'Fresh start'} onPress={press => make($, press.surface)} />
        <Button
          key="later"
          label="Not now"
          onPress={async () => {
            await update($, step, () => 'idle' as const)
            await update($, quietUntil, () => size + QUIET_FOR)
          }}
        />
      </Box>
    )
  })
}
