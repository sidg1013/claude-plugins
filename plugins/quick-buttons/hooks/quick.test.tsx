import { expect, mock, test } from 'claude-code/testing'

import { clean } from './register'

const BAND = {
  plugin: 'quick-buttons',
  component: 'AbovePrompt',
  surface: 'desktop',
  props: {
    hasSurvey: false, isCollapsed: false, isWorking: false,
    maxRows: 12, bodyColumns: 95, scroll: { offset: 0, bodyRows: 16 }, view: {},
  },
} as any

const FILE = JSON.stringify([
  { label: 'Test and save', say: 'Run the tests and save to GitHub' },
  { label: 'Fix it', say: 'Find the cause and fix it' },
])

function stage(on: any, o: { store?: Record<string, unknown>; remote?: string; submit?: any } = {}) {
  const clock = mock.clock(on)
  const sent: any[] = []
  const toasts: string[] = []
  mock.store(on, o.store ?? {})
  mock.env(on, { CLAUDE_CODE_REMOTE: o.remote ?? '' })
  on('fs.read', (_: any, e: any) => ({ value: e.path.endsWith('buttons.json') ? FILE : '' }))
  on('command.register', (_: any, e: any) => ({ value: { command: e.name } }))
  on('session.start', () => ({ cwd: '/' }))
  on('ui.toast', (_: any, e: any) => {
    toasts.push(e.text)
    return { value: undefined }
  })
  on('prompt.submit', (_: any, e: any) => {
    sent.push(e)
    return o.submit ?? { text: e.text }
  })
  return { clock, sent, toasts }
}

const START = { cwd: '/', surface: 'desktop', isInteractive: true } as any
const run = ($: any, args: string) => $.command.run({ command: 'quick', args })

test('the buttons come from buttons.json, and a tap sends the message as the person', async ($, on) => {
  const { clock, sent } = stage(on)
  await $.session.start(START)
  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ key: 'quick-0' }))?.text).toBe('Test and save')
  await ui.press({ key: 'quick-0' })
  await clock.advance(100)
  expect(sent.length).toBe(1)
  expect(sent[0].text).toBe('Run the tests and save to GitHub')
  expect(sent[0].asUser).toBe(true)
  await ui.unmount()
})

test('the row makes room while Claude works', async ($, on) => {
  stage(on)
  await $.session.start(START)
  const ui = await $.ui.mount({ ...BAND, props: { ...BAND.props, isWorking: true } })
  expect(await ui.find({ type: 'Button' })).toBeUndefined()
  await ui.unmount()
})

test('/quick 2 and /quick <name> work where no button is drawn', async ($, on) => {
  const { clock, sent } = stage(on)
  await $.session.start(START)
  expect((await run($, '2')).text).toBe('Sending "Fix it".')
  await clock.advance(100)
  await run($, 'fix it')
  await clock.advance(100)
  expect(sent.map(s => s.text)).toEqual(['Find the cause and fix it', 'Find the cause and fix it'])
  expect((await run($, '9')).text?.startsWith("I don't see that one.")).toBe(true)
})

test('/quick add, remove and reset change the row and are kept', async ($, on) => {
  stage(on, { remote: 'true' })
  await $.session.start(START)
  const added = await run($, 'add Explain: Explain this: like I am new')
  expect(added.text?.includes('buttons.json')).toBe(true)
  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ key: 'quick-2' }))?.text).toBe('Explain')
  expect((await run($, '')).text?.includes('3. Explain: Explain this: like I am new')).toBe(true)
  await run($, 'remove 1')
  expect((await ui.find({ key: 'quick-0' }))?.text).toBe('Fix it')
  await run($, 'reset')
  expect((await ui.find({ key: 'quick-0' }))?.text).toBe('Test and save')
  expect(await ui.find({ key: 'quick-2' })).toBeUndefined()
  expect((await run($, 'add no colon here')).text?.startsWith('Write it like this')).toBe(true)
  await ui.unmount()
})

test('your own buttons are there again in the next chat on this computer', async ($, on) => {
  stage(on, { store: { 'buttons-v1': [{ label: 'Mine', say: 'Do mine' }] } })
  await $.session.start(START)
  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ key: 'quick-0' }))?.text).toBe('Mine')
  expect(await ui.find({ key: 'quick-1' })).toBeUndefined()
  await ui.unmount()
})

test('a message that is turned away says so', async ($, on) => {
  const { clock, toasts } = stage(on, { submit: { drop: 'the session was stopped' } })
  await $.session.start(START)
  await run($, '1')
  await clock.advance(100)
  expect(toasts.length).toBe(1)
})

test('broken entries are left out', async () => {
  expect(clean('nonsense')).toEqual([])
  expect(clean([{ label: 'A', say: 'a' }, { label: '', say: 'b' }, { say: 'c' }, null, { label: 'A', say: 'd' }])).toEqual([
    { label: 'A', say: 'a' },
  ])
})
