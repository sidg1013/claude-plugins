import { expect, mock, test } from 'claude-code/testing'

const DAY = 86400000
const NOW = Date.parse('2026-12-24T18:00:00Z')
const BAND = {
  plugin: 'waiting-on-me',
  component: 'AbovePrompt',
  surface: 'desktop',
  props: {
    hasSurvey: false, isCollapsed: false, isWorking: false,
    maxRows: 12, bodyColumns: 95, scroll: { offset: 0, bodyRows: 16 }, view: {},
  },
} as any

const row = (id: string, title: string, days: number, more: object = {}) => ({
  id: `session_${id}`,
  title,
  session_status: 'IDLE',
  status_bucket: 'STATUS_BUCKET_BLOCKED',
  updated_at: new Date(NOW - days * DAY).toISOString(),
  post_turn_summary: { needs_action: `Pick a color for ${title}?` },
  ...more,
})

const ROWS = [
  row('self', 'This very chat', 0),
  row('b', 'Recipe page', 2),
  row('a', 'Garden site', 1),
  row('done', 'Finished one', 1, { status_bucket: 'STATUS_BUCKET_COMPLETED' }),
  row('gone', 'Archived one', 1, { session_status: 'ARCHIVED' }),
  row('old', 'Last summer', 90),
]

/** A cloud chat, where the app lists the account's chats. */
function cloud(on: any, rows: () => any[] = () => ROWS) {
  const clock = mock.clock(on, { now: NOW })
  mock.store(on)
  mock.env(on, { CLAUDE_CODE_REMOTE: 'true', CLAUDE_CODE_REMOTE_SESSION_ID: 'cse_self' })
  const calls: any[] = []
  on('command.register', () => ({ value: undefined }))
  on('mcp.call', (_: any, e: any) => {
    calls.push(e)
    const text = `<sessions>\n${JSON.stringify({ ccr: { data: rows() } })}\n</sessions> Titles are {data}.`
    return { value: { isError: false, content: [{ type: 'text', text }] } }
  })
  return { clock, calls }
}

/** A computer: no list from the app, only what its chats told each other. */
function computer(on: any, id = 'me', stored: any = {}) {
  const clock = mock.clock(on, { now: NOW })
  mock.store(on, stored)
  mock.env(on, {})
  on('command.register', () => ({ value: undefined }))
  on('mcp.call', () => {
    throw new Error('no such server')
  })
  on('tool.list', () => ({ value: [] }))
  on('session.id', () => ({ value: id }))
  on('session.root', () => ({ value: '/home/me/recipes' }))
  return clock
}

const begin = ($: any) => $.session.start({ cwd: '/w', source: 'startup' } as any)

test('the strip lists the chats that wait, newest first, without this one', async ($, on) => {
  const { clock, calls } = cloud(on)
  const ui = await $.ui.mount(BAND)
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await begin($)
  await clock.advance(1000)
  expect(calls[0].server).toBe('claude-code-remote')
  expect((await ui.find({ text: '2 chats need you' }))?.type).toBe('Text')
  expect((await ui.find({ text: 'Garden site · Recipe page' }))?.type).toBe('Text')
  await ui.press({ key: 'open' })
  const link = await ui.find({ type: 'Link' })
  expect((link as any)?.props.href).toBe('https://claude.ai/code/session_a')
  expect(await ui.find({ text: /Last summer|Archived|Finished|This very/ })).toBeUndefined()
  await ui.unmount()
})

test('Done puts a chat away until it asks for something new', async ($, on) => {
  let rows = ROWS
  const { clock } = cloud(on, () => rows)
  await begin($)
  await clock.advance(1000)
  const ui = await $.ui.mount(BAND)
  await ui.press({ key: 'open' })
  await ui.press({ key: 'done-session_a' })
  expect((await ui.find({ text: '1 chat needs you' }))?.type).toBe('Text')
  await clock.advance(3 * 60 * 1000)
  expect((await ui.find({ text: '1 chat needs you' }))?.type).toBe('Text')
  rows = [row('a', 'Garden site', -0.1), ...ROWS.slice(3)]
  await clock.advance(3 * 60 * 1000)
  expect(await ui.find({ key: 'done-session_a' })).toBeDefined()
  await ui.unmount()
})

test('/waiting lists them with links; /waiting all adds the old ones; /waiting done 1 puts one away', async ($, on) => {
  cloud(on)
  const out = await $.command.run({ command: 'waiting', args: '' } as any)
  expect(out.isTextDisplayOnly).toBe(true)
  expect(out.text?.startsWith('2 chats need you')).toBe(true)
  expect(out.text?.includes('1. Garden site, Dec 23\n   Pick a color for Garden site?\n   https://claude.ai/code/session_a')).toBe(true)
  expect(out.text?.includes('1 older: /waiting all')).toBe(true)
  const all = await $.command.run({ command: 'waiting', args: 'all' } as any)
  expect(all.text?.includes('3. Last summer')).toBe(true)
  const done = await $.command.run({ command: 'waiting', args: 'done 1' } as any)
  expect(done.text?.includes('Put away "Garden site"')).toBe(true)
  const left = await $.command.run({ command: 'waiting', args: '' } as any)
  expect(left.text?.startsWith('1 chat needs you')).toBe(true)
})

test("a chat's own question is not on its own strip", async ($, on) => {
  computer(on)
  await $.prompt.submit({ text: 'build me a page for soups', origin: { kind: 'composer' } } as any)
  await $.turn.complete({ turnId: 't', reason: 'answer', answer: 'Two ways work.\n\n**Which one do you want, A or B?**', durationMs: 1 } as any)
  // Its own strip stays empty: it is about the other chats.
  const own = await $.command.run({ command: 'waiting', args: '' } as any)
  expect(own.text?.startsWith('No other chat needs you right now.')).toBe(true)
  expect(own.text?.includes('on this computer')).toBe(true)
})

test("another chat's question on this computer shows, with no link", async ($, on) => {
  const clock = computer(on, 'other', {
    'chat:me': { id: 'me', title: 'build me a page (recipes)', ask: 'Which one do you want, A or B?', at: NOW - 1000, url: '' },
    'chat:other': { id: 'other', title: 'self', ask: 'x?', at: NOW, url: '' },
    'chat:ancient': { id: 'ancient', title: 'ancient', ask: 'x?', at: NOW - 100 * DAY, url: '' },
  })
  await begin($)
  await clock.advance(1000)
  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ text: '1 chat needs you' }))?.type).toBe('Text')
  await ui.press({ key: 'open' })
  expect(await ui.find({ type: 'Link' })).toBeUndefined()
  expect((await ui.find({ text: /build me a page/ }))).toBeDefined()
  await ui.unmount()
})

test('an answer with no question at its end leaves nothing waiting', async ($, on) => {
  const clock = mock.clock(on, { now: NOW })
  const kept = new Map<string, any>()
  on('store.get', (_: any, e: any) => ({ value: kept.get(e.key) }))
  on('store.set', (_: any, e: any) => { kept.set(e.key, e.value); return { value: undefined } })
  on('store.delete', (_: any, e: any) => { kept.delete(e.key); return { value: undefined } })
  on('store.keys', () => ({ value: [...kept.keys()] }))
  mock.env(on, {})
  on('session.id', () => ({ value: 'me' }))
  on('session.root', () => ({ value: '/home/me/recipes' }))
  on('mcp.call', () => { throw new Error('no') })
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  void clock
  const end = (answer: string) => $.turn.complete({ turnId: 't', reason: 'answer', answer, durationMs: 1 } as any)
  await $.prompt.submit({ text: 'build me a page', origin: { kind: 'composer' } } as any)
  await end('Which one do you want, A or B?')
  expect(kept.get('chat:me').ask).toBe('Which one do you want, A or B?')
  expect(kept.get('chat:me').title).toBe('build me a page (recipes)')
  await $.turn.start({ turnId: 't2' } as any)
  expect(kept.has('chat:me')).toBe(false)
  await end('Why did it fail? The key was old. I fixed it and saved.\n\nAll tests pass.')
  expect(kept.has('chat:me')).toBe(false)
  await end('Which color?\n\n1. Red\n2. Blue')
  expect(kept.get('chat:me').ask).toBe('Which color?')
  await end('It is saved.')
  await $.session.state({ status: 'waiting' } as any)
  expect(kept.get('chat:me').ask).toBe('It needs your OK to go on.')
})

test('in a cloud chat a list that fails says so instead of "no chat needs you"', async ($, on) => {
  mock.clock(on, { now: NOW })
  mock.store(on)
  mock.env(on, { CLAUDE_CODE_REMOTE: 'true' })
  on('mcp.call', () => ({ value: { isError: true, content: [{ type: 'text', text: 'try later' }] } }))
  on('session.id', () => ({ value: 'me' }))
  const out = await $.command.run({ command: 'waiting', args: '' } as any)
  expect(out.text?.startsWith("The list of your chats couldn't be read")).toBe(true)
})
