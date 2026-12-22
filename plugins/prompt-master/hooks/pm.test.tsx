import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'prompt-master',
  component: 'AbovePrompt',
  surface: 'desktop',
  props: {
    hasSurvey: false, isCollapsed: false, isWorking: false,
    maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 9 },
  },
} as any

function engine(on: any, seen: { text: string; context: readonly string[] }[]) {
  on('prompt.read', () => ({ value: { text: '', cursor: 0 } }))
  on('prompt.submit', (_: any, e: any) => {
    seen.push({ text: e.text, context: e.context ?? [] })
    return { text: e.text, context: e.context }
  })
}

test('button arms one send, then turns off', async ($, on) => {
  const seen: { text: string; context: readonly string[] }[] = []
  engine(on, seen)
  const ui = await $.ui.mount(BAND)
  expect((await ui.find({ type: 'Button' }))?.text).toBe('Prompt Master')
  await ui.press({ key: 'prompt-master' })
  expect((await ui.find({ type: 'Button' }))?.text).toBe('Prompt Master: ON')
  await $.prompt.submit({ text: 'help me study for APUSH', origin: { kind: 'composer' } } as any)
  await $.prompt.submit({ text: 'thanks', origin: { kind: 'composer' } } as any)
  expect(seen[0]?.context.some(c => c.includes('You are Prompt Master'))).toBe(true)
  expect(seen[1]?.context.length).toBe(0)
  expect((await ui.find({ type: 'Button' }))?.text).toBe('Prompt Master')
  await ui.unmount()
})

test('pressing twice cancels', async ($, on) => {
  const seen: { text: string; context: readonly string[] }[] = []
  engine(on, seen)
  const ui = await $.ui.mount(BAND)
  await ui.press({ key: 'prompt-master' })
  await ui.press({ key: 'prompt-master' })
  await $.prompt.submit({ text: 'hello', origin: { kind: 'composer' } } as any)
  expect(seen[0]?.context.length).toBe(0)
  await ui.unmount()
})

test('/pm is registered and /pm <request> sends it with the instructions', async ($, on) => {
  const seen: { text: string; context: readonly string[] }[] = []
  engine(on, seen)
  const names: string[] = []
  let timers = 0
  on('clock.after', () => { timers += 1; return { value: { cancel: () => {} } } })
  on('command.register', (_: any, e: any) => { names.push(e.name); return { value: { command: e.name } } })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as any)
  expect(names).toEqual(['pm'])
  const out = await $.command.run({ command: 'pm', args: 'plan a trip' } as any)
  expect(out.text).toBe('Prompt Master: rewriting your request first.')
  expect(timers).toBe(1)
  // The timer's submit, as the engine would raise it for the plugin.
  await $.prompt.submit({ text: 'plan a trip', origin: { kind: 'plugin', name: 'prompt-master' } } as any)
  expect(seen[0]?.context.some(c => c.includes('You are Prompt Master'))).toBe(true)
  await $.prompt.submit({ text: 'plan a trip', origin: { kind: 'composer' } } as any)
  expect(seen[1]?.context.length).toBe(0)
})

test('a taken command name does not break start-up', async ($, on) => {
  on('command.register', () => { throw new Error('taken') })
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  const r = await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true } as any)
  expect(r).toBeDefined()
})
