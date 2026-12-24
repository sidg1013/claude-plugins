import { expect, test } from 'claude-code/testing'

import { transcript } from './register'

const BAND = {
  plugin: 'fresh-start',
  component: 'AbovePrompt',
  surface: 'desktop',
  props: {
    hasSurvey: false, isCollapsed: false, isWorking: false,
    maxRows: 12, bodyColumns: 95, scroll: { offset: 0, bodyRows: 16 }, view: {},
  },
} as any

const TURN = { turnId: 't', reason: 'answer', answer: 'Done.', durationMs: 1, isAborted: false } as any

type Stage = { tokens: number; isWarm: boolean; fork?: any; complete?: any; canCopy?: boolean }

function stage(on: any, s: Stage) {
  const seen = { forks: [] as any[], completes: [] as any[], copies: [] as any[], runs: [] as any[] }
  on('session.usage', () => ({
    value: {
      startedAt: 0, rateLimits: [],
      context: { tokens: s.tokens, window: 1000000, percent: Math.round(s.tokens / 10000) },
      promptCache: { isWarm: s.isWarm, ttl: '1h' },
    },
  }))
  on('session.messages', () => ({
    value: [
      { role: 'user', text: 'Build the donate page', toolUses: [] },
      { role: 'assistant', text: '', toolUses: [{}] },
      { role: 'assistant', text: 'The donate page is built.', toolUses: [] },
    ],
  }))
  on('session.redact', (_: any, e: any) => ({ value: e.text.replace('sk-secret', '[REDACTED]') }))
  on('model.fork', (_: any, e: any) => {
    seen.forks.push(e)
    return { value: s.fork ?? { isAnswered: true, text: '## What we are doing\nThe donate page. sk-secret' } }
  })
  on('model.complete', (_: any, e: any) => {
    seen.completes.push(e)
    return { value: s.complete ?? { isAnswered: true, text: '## Done so far\n- The page' } }
  })
  on('ui.copy', (_: any, e: any) => {
    seen.copies.push(e)
    return { value: s.canCopy === false ? { isCopied: false, reason: 'no path' } : { isCopied: true } }
  })
  on('ui.toast', () => ({ value: undefined }))
  on('ui.log', () => ({ value: undefined }))
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('session.start', () => ({ cwd: '/' }))
  on('turn.complete', () => ({ text: '' }))
  on('command.run', (_: any, e: any) => {
    seen.runs.push(e)
    return { text: '' }
  })
  return seen
}

test('a short chat shows nothing, a long one shows the button', async ($, on) => {
  const s: Stage = { tokens: 40000, isWarm: true }
  stage(on, s)
  await $.turn.complete(TURN)
  const ui = await $.ui.mount(BAND)
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  s.tokens = 430000
  await $.turn.complete(TURN)
  expect((await ui.find({ key: 'fresh' }))?.text).toBe('Fresh start')
  expect(await ui.find({ type: 'Text', text: /430,000 tokens/ })).toBeDefined()
  await ui.unmount()
})

test('the button stays out of the way while Claude works', async ($, on) => {
  stage(on, { tokens: 430000, isWarm: true })
  await $.turn.complete(TURN)
  const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, isWorking: true } })
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

test('a press asks the chat itself while it is cached, masks keys and copies the summary', async ($, on) => {
  const seen = stage(on, { tokens: 430000, isWarm: true })
  await $.turn.complete(TURN)
  const ui = await $.ui.mount(BAND)
  await ui.press({ key: 'fresh' })
  expect(seen.forks.length).toBe(1)
  expect(seen.completes.length).toBe(0)
  expect(seen.copies[0].text.startsWith('This is a summary of an earlier chat')).toBe(true)
  expect(seen.copies[0].text.includes('sk-secret')).toBe(false)
  expect(seen.copies[0].surface).toBe('desktop')
  expect(await ui.find({ type: 'Text', text: /Summary copied/ })).toBeDefined()
  await $.turn.complete(TURN)
  expect((await ui.find({ key: 'fresh' }))?.text).toBe('Fresh start')
  await ui.unmount()
})

test('a chat that has gone cold is read by Sonnet, from its words alone', async ($, on) => {
  const seen = stage(on, { tokens: 430000, isWarm: false })
  const out = await $.command.run({ command: 'fresh', args: '' } as any)
  expect(seen.forks.length).toBe(0)
  expect(seen.completes[0].model).toBe('sonnet')
  expect(seen.completes[0].prompt.includes('PERSON: Build the donate page')).toBe(true)
  expect(out.text?.includes('- The page')).toBe(true)
  expect(out.isTextDisplayOnly).toBe(true)
})

test('when the copy fails, the row says to copy it by hand', async ($, on) => {
  stage(on, { tokens: 430000, isWarm: true, canCopy: false })
  const out = await $.command.run({ command: 'fresh', args: '' } as any)
  expect(out.text?.startsWith('Copy the text between the lines')).toBe(true)
  const ui = await $.ui.mount(BAND)
  expect(await ui.find({ type: 'Text', text: /Press Show it/ })).toBeDefined()
  await ui.unmount()
})

test('/fresh show prints the same summary without paying again', async ($, on) => {
  const seen = stage(on, { tokens: 430000, isWarm: true })
  await $.command.run({ command: 'fresh', args: '' } as any)
  const out = await $.command.run({ command: 'fresh', args: 'show' } as any)
  expect(seen.forks.length).toBe(1)
  expect(out.text?.includes('The donate page.')).toBe(true)
})

test('no answer says so and offers another try', async ($, on) => {
  stage(on, {
    tokens: 430000, isWarm: true,
    fork: { isAnswered: false, reason: 'nothing-to-fork' }, complete: { isAnswered: false, reason: 'api-error' },
  })
  await $.turn.complete(TURN)
  const ui = await $.ui.mount(BAND)
  await ui.press({ key: 'fresh' })
  expect((await ui.find({ key: 'fresh' }))?.text).toBe('Try again')
  await ui.unmount()
})

test('Not now keeps the button away until the chat has grown a lot more', async ($, on) => {
  const s: Stage = { tokens: 200000, isWarm: true }
  stage(on, s)
  await $.turn.complete(TURN)
  const ui = await $.ui.mount(BAND)
  await ui.press({ key: 'later' })
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  s.tokens = 310000
  await $.turn.complete(TURN)
  expect((await ui.find({ key: 'fresh' }))?.text).toBe('Fresh start')
  await ui.unmount()
})

test('the words of a long chat keep its start and its end', async () => {
  const rows = [
    { role: 'user', text: 'the very first ask' },
    ...Array.from({ length: 50 }, (_, i) => ({ role: 'assistant', text: `part ${i} ${'x'.repeat(100)}` })),
  ]
  const words = transcript(rows, 1500)
  expect(words.startsWith('PERSON: the very first ask')).toBe(true)
  expect(words.includes('part 49')).toBe(true)
  expect(words.includes('part 10 ')).toBe(false)
  expect(words.length < 1700).toBe(true)
  expect(transcript([], 1000)).toBe('')
})
