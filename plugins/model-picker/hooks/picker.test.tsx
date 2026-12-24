import { expect, mock, test } from 'claude-code/testing'

const BEST = 'claude-best-1'
const BAND = {
  plugin: 'model-picker',
  component: 'AbovePrompt',
  surface: 'desktop',
  props: {
    hasSurvey: false, isCollapsed: false, isWorking: false,
    maxRows: 12, bodyColumns: 95, scroll: { offset: 0, bodyRows: 16 }, view: {},
  },
} as any

type Stage = { verdict: string; tokens?: number; isWarm: boolean; broken: string[]; sorts: any[]; models: string[]; sent: any[] }

function stage(on: any, more: Partial<Stage> = {}): Stage {
  const s: Stage = { verdict: 'LOOKUP', isWarm: false, broken: [], sorts: [], models: [], sent: [], ...more }
  mock.store(on)
  on('command.register', () => ({ value: undefined }))
  on('model.complete', (_: any, e: any) => {
    s.sorts.push(e)
    return { value: s.verdict ? { isAnswered: true, text: s.verdict } : { isAnswered: false, reason: 'timeout' } }
  })
  on('session.usage', () => ({
    value: { startedAt: 0, rateLimits: [], context: { tokens: s.tokens, window: 200000 }, promptCache: { isWarm: s.isWarm, ttl: '5m' } },
  }))
  on('prompt.submit', (_: any, e: any) => {
    s.sent.push(e)
    return { text: e.text, context: e.context, origin: e.origin }
  })
  on('turn.step', async function* (_: any, e: any) {
    s.models.push(e.model)
    if (s.broken.includes(e.model)) return { turnId: e.turnId, index: e.index, answer: '', toolUses: [], stopReason: null, usage: null }
    yield { kind: 'text', index: 0, text: 'ok' }
    return { turnId: e.turnId, index: e.index, answer: 'ok', toolUses: [], stopReason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1, model: e.model } }
  })
  return s
}

let turns = 0
/** One message and the turn it starts, with `steps` requests; the models that answered them. */
async function say($: any, s: Stage, text: string, o: any = {}): Promise<string[]> {
  const turnId = `t${++turns}`
  s.models = []
  await $.prompt.submit({ text, origin: { kind: 'composer' }, ...o.submit })
  await $.turn.start({ turnId, text })
  for (let index = 0; index < (o.steps ?? 1); index++) {
    const stream = $.turn.step({ turnId, index, model: o.model ?? BEST, messageCount: 1, ...o.step })
    let piece = await stream.next()
    while (!piece.done) piece = await stream.next()
  }
  await $.turn.complete({ turnId, reason: 'answer', answer: o.answer ?? 'ok', durationMs: 1, isAborted: false })
  return s.models
}

test('a look-up goes to Haiku, a small job to Sonnet, and the rest stays', async ($, on) => {
  const s = stage(on)
  expect(await say($, s, 'which branch am I on?')).toEqual(['haiku'])
  expect(s.sorts[0].model).toBe('haiku')
  expect(s.sorts[0].prompt.includes('which branch am I on?')).toBe(true)
  s.verdict = 'SIMPLE'
  expect(await say($, s, 'make the title blue')).toEqual(['sonnet'])
  s.verdict = 'HARD'
  expect(await say($, s, 'add a sign-in page')).toEqual([BEST])
})

test('an unclear, missing or failed sorting leaves the model alone', async ($, on) => {
  const s = stage(on, { verdict: 'LOOKUP or HARD' })
  expect(await say($, s, 'hm?')).toEqual([BEST])
  s.verdict = 'It depends.'
  expect(await say($, s, 'hm?')).toEqual([BEST])
  s.verdict = ''
  expect(await say($, s, 'hm?')).toEqual([BEST])
})

test('long messages, pictures, extra instructions and other mods are not even sorted', async ($, on) => {
  const s = stage(on)
  expect(await say($, s, 'word '.repeat(150))).toEqual([BEST])
  expect(await say($, s, 'what is this?', { submit: { attachments: [{ kind: 'image' }] } })).toEqual([BEST])
  expect(await say($, s, 'what is this?', { submit: { context: ['Rewrite the prompt first.'] } })).toEqual([BEST])
  expect(await say($, s, 'Yes, run it.', { submit: { origin: { kind: 'plugin', name: 'prompt-master', asUser: true } } })).toEqual([BEST])
  expect(s.sorts.length).toBe(0)
  expect(await say($, s, 'Where are we?', { submit: { origin: { kind: 'plugin', name: 'quick-buttons', asUser: true } } })).toEqual(['haiku'])
})

test('a warm or a long chat is left alone, and a cold short one is not', async ($, on) => {
  const s = stage(on, { tokens: 50000, isWarm: true })
  expect(await say($, s, 'which branch?')).toEqual([BEST])
  expect(s.sorts.length).toBe(0)
  s.tokens = 30000
  expect(await say($, s, 'which branch?')).toEqual(['haiku'])
  await say($, s, 'a big one', { submit: { origin: { kind: 'plugin', name: 'x' } } })
  s.verdict = 'SIMPLE'
  expect(await say($, s, 'make it blue')).toEqual([BEST])
  s.isWarm = false
  s.tokens = 50000
  expect(await say($, s, 'make it blue')).toEqual(['sonnet'])
  s.tokens = 90000
  expect(await say($, s, 'make it blue')).toEqual([BEST])
})

test('once on Sonnet it stays there for easy messages, whose cache is the warm one', async ($, on) => {
  const s = stage(on, { verdict: 'SIMPLE' })
  expect(await say($, s, 'make it blue')).toEqual(['sonnet'])
  s.tokens = 55000
  s.isWarm = true
  s.verdict = 'LOOKUP'
  expect(await say($, s, 'which blue is it?')).toEqual(['sonnet'])
  s.verdict = 'HARD'
  expect(await say($, s, 'now build the shop')).toEqual([BEST])
})

test('the whole turn stays on one model, and a job that drags on goes back to the best', async ($, on) => {
  const s = stage(on)
  const models = await say($, s, 'which branch?', { steps: 9 })
  expect(models).toEqual([...Array(6).fill('haiku'), ...Array(3).fill(BEST)])
  expect(s.sorts.length).toBe(1)
  const ui = await $.ui.mount(BAND)
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

test("when the cheaper model can't be reached the person's own model answers", async ($, on) => {
  const s = stage(on, { broken: ['haiku'] })
  expect(await say($, s, 'which branch?', { steps: 2 })).toEqual(['haiku', BEST, BEST])
  const ui = await $.ui.mount(BAND)
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

test('the row says who answered, and Redo asks the best model again', async ($, on) => {
  const s = stage(on)
  const ui = await $.ui.mount(BAND)
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await say($, s, 'which branch?')
  expect((await ui.find({ text: 'Haiku answered that: a quick look-up.' }))?.type).toBe('Text')
  await ui.press({ key: 'redo' })
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  const sent = s.sent.at(-1)
  expect(sent.origin.name).toBe('model-picker')
  expect(await say($, s, sent.text, { submit: { origin: sent.origin } })).toEqual([BEST])
  await ui.unmount()
})

test('subagents keep their own model', async ($, on) => {
  const s = stage(on)
  await $.prompt.submit({ text: 'which branch?', origin: { kind: 'composer' } } as any)
  const stream = $.turn.step({ turnId: 'a', index: 0, model: 'claude-worker', messageCount: 1, agentId: 'a1' } as any) as any
  while (!(await stream.next()).done);
  expect(s.models).toEqual(['claude-worker'])
  expect(s.sorts.length).toBe(0)
})

test('/picker off, on and best', async ($, on) => {
  const s = stage(on)
  const run = (args: string) => $.command.run({ command: 'picker', args } as any)
  await run('best')
  expect(await say($, s, 'which branch?')).toEqual([BEST])
  expect(await say($, s, 'which branch?')).toEqual(['haiku'])
  expect((await run('off')).text?.startsWith('Off.')).toBe(true)
  expect(await say($, s, 'which branch?')).toEqual([BEST])
  expect((await run('')).text?.startsWith('Model picker is off.')).toBe(true)
  await run('on')
  expect(await say($, s, 'which branch?')).toEqual(['haiku'])
})

test('a chat already on Haiku is never touched', async ($, on) => {
  const s = stage(on)
  expect(await say($, s, 'which branch?', { model: 'claude-haiku-4' })).toEqual(['claude-haiku-4'])
  expect(s.sorts.length).toBe(0)
})
