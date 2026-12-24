import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'plain-english',
  component: 'AbovePrompt',
  surface: 'desktop',
  props: {
    hasSurvey: false, isCollapsed: false, isWorking: false,
    maxRows: 12, bodyColumns: 95, scroll: { offset: 0, bodyRows: 16 }, view: {},
  },
} as any

const LONG = 'Rebase the branch onto main, then force-push with lease. '.repeat(10)
const turn = (answer: string, more: object = {}) =>
  ({ turnId: 't', reason: 'answer', answer, durationMs: 1, isAborted: false, ...more }) as any

function stage(on: any, reply: any = { isAnswered: true, text: '1. Open the page.\n2. Press Save.' }) {
  const seen = { asks: [] as any[], runs: [] as any[] }
  on('model.complete', (_: any, e: any) => {
    seen.asks.push(e)
    return { value: reply }
  })
  on('session.messages', () => ({ value: [] }))
  on('ui.toast', () => ({ value: undefined }))
  on('prompt.submit', (_: any, e: any) => ({ text: e.text }))
  on('turn.complete', () => ({ text: '' }))
  return seen
}

test('the button shows after a long answer and not after a short one', async ($, on) => {
  stage(on)
  const ui = await $.ui.mount(BAND)
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await $.turn.complete(turn('Done.'))
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await $.turn.complete(turn(LONG))
  expect((await ui.find({ key: 'plain' }))?.text).toBe('Plain English')
  await ui.unmount()
})

test("a subagent's answer is not the last answer", async ($, on) => {
  stage(on)
  await $.turn.complete(turn(LONG, { agentId: 'a1' }))
  const ui = await $.ui.mount(BAND)
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

test('/plain sends only the last question and answer to Sonnet, and Claude can read the result', async ($, on) => {
  const seen = stage(on)
  await $.prompt.submit({ text: 'how do I update my branch?', origin: { kind: 'composer' } } as any)
  await $.turn.complete(turn(LONG))
  const out = await $.command.run({ command: 'plain', args: '' } as any)
  expect(seen.asks.length).toBe(1)
  expect(seen.asks[0].model).toBe('sonnet')
  expect(seen.asks[0].prompt.includes('how do I update my branch?')).toBe(true)
  expect(seen.asks[0].prompt.includes('force-push')).toBe(true)
  expect(out.text?.includes('2. Press Save.')).toBe(true)
  expect(out.isTextDisplayOnly).toBeUndefined()
  const ui = await $.ui.mount(BAND)
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

test('the button runs the same command', async ($, on) => {
  const seen = stage(on)
  await $.turn.complete(turn(LONG))
  const ui = await $.ui.mount(BAND)
  await ui.press({ key: 'plain' })
  for (let i = 0; i < 20 && seen.asks.length === 0; i++) await Promise.resolve()
  expect(seen.asks.length).toBe(1)
  await ui.unmount()
})

test('with no answer yet it says so, and asks nothing', async ($, on) => {
  const seen = stage(on)
  const out = await $.command.run({ command: 'plain', args: '' } as any)
  expect(out.text).toBe("There's no answer to redo yet.")
  expect(seen.asks.length).toBe(0)
})

test('a failed request says so and keeps the button', async ($, on) => {
  stage(on, { isAnswered: false, reason: 'api-error', status: 529 })
  await $.turn.complete(turn(LONG))
  const out = await $.command.run({ command: 'plain', args: '' } as any)
  expect(out.text?.includes("couldn't redo it")).toBe(true)
  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ key: 'plain' }))?.text).toBe('Plain English')
  await ui.unmount()
})
