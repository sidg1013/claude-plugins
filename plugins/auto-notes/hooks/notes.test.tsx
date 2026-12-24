import { expect, mock, test } from 'claude-code/testing'

const NOW = Date.parse('2026-12-24T15:00:00Z')
const MIN = 60 * 1000
const ROOT = '/work/site'
const REPLY = `TITLE: Fix the sign-up button
DONE:
- The sign-up button works again on phones.
- The tests pass.
TODO:
- Look at it on your iPad.`

type Repo = { branch: string; head: string; remote: string; subjects: string[]; files: string[]; dirty: string[]; ran: string[] }

/** A pretend project, computer and Sonnet. */
function stage(on: any, o: { env?: any; repo?: Partial<Repo> | null; reply?: string } = {}) {
  const clock = mock.clock(on, { now: NOW })
  mock.store(on)
  mock.env(on, o.env ?? {})
  const repo: Repo = { branch: 'claude/button', head: 'aaa', remote: 'aaa', subjects: [], files: [], dirty: [], ran: [], ...o.repo }
  const written = new Map<string, string>()
  const asks: any[] = []
  on('command.register', () => ({ value: undefined }))
  on('session.root', () => ({ value: ROOT }))
  on('session.id', () => ({ value: 'abcd-1234' }))
  on('session.redact', (_: any, e: any) => ({ value: e.text.replace(/sk-\w+/g, '[REDACTED]') }))
  on('ui.toast', () => ({ value: undefined }))
  on('fs.read', (_: any, e: any) => ({ value: written.get(e.path) ?? '' }))
  on('fs.write', (_: any, e: any) => {
    written.set(e.path, e.data ?? e.text)
    repo.dirty.push(e.path.slice(ROOT.length + 1))
    return { value: undefined }
  })
  on('model.complete', (_: any, e: any) => {
    asks.push(e)
    return { value: { isAnswered: true, text: o.reply ?? REPLY } }
  })
  on('tool.call', () => ({ result: 'ok' }))
  on('process.run', (_: any, e: any) => {
    const [, verb, ...args] = e.argv
    const say = (stdout: string, exitCode = 0) => ({ value: { exitCode, stdout, stderr: '' } })
    if (o.repo === null) return say('', 128)
    repo.ran.push(verb)
    if (verb === 'rev-parse') return say(args[0] === 'HEAD' ? repo.head : ROOT)
    if (verb === 'branch') return say(repo.branch)
    if (verb === 'log') return say((args.includes('--name-only') ? repo.files : repo.subjects).join('\n'))
    if (verb === 'ls-remote') return say(repo.remote ? `${repo.remote}\trefs/heads/${repo.branch}` : '')
    if (verb === 'status') return say(repo.dirty.map(f => `?? ${f}`).join('\n'))
    if (verb === 'commit') {
      repo.head = 'note'
      repo.dirty = []
    }
    if (verb === 'push') repo.remote = repo.head
    return say('', verb === 'grep' ? 1 : 0)
  })
  return { clock, repo, written, asks }
}

let turns = 0
async function work($: any, o: { say?: string; edits?: string[]; answer?: string } = {}) {
  const turnId = `t${++turns}`
  await $.prompt.submit({ text: o.say ?? 'fix the sign-up button', origin: { kind: 'composer' } })
  await $.turn.start({ turnId, text: '' })
  for (const f of o.edits ?? []) await $.tool.call({ tool: 'Edit', file_path: f, old_string: 'a', new_string: 'b' })
  await $.turn.complete({ turnId, reason: 'answer', answer: o.answer ?? 'Fixed it.', durationMs: 1, isAborted: false })
}

test('five quiet minutes after work the note is written, in the notes folder', async ($, on) => {
  const s = stage(on)
  await work($, { edits: [`${ROOT}/src/button.ts`, '/tmp/scratch.ts'] })
  await s.clock.advance(4 * MIN)
  expect(s.asks.length).toBe(0)
  await s.clock.advance(MIN)
  expect(s.asks[0].model).toBe('sonnet')
  expect(s.asks[0].prompt.includes('fix the sign-up button')).toBe(true)
  const [[path, text] = ['', '']] = [...s.written]
  expect(path).toBe(`${ROOT}/notes/2026-12-24-fix-the-sign-up-button-1234.md`)
  expect(text.startsWith('# Fix the sign-up button\n\n2026-12-24, branch claude/button\n\n## Done\n\n- The sign-up')).toBe(true)
  expect(text.includes('## Still to do\n\n- Look at it on your iPad.')).toBe(true)
  expect(text.includes('## Files changed\n\n- src/button.ts\n\n')).toBe(true)
  expect(text.includes('scratch')).toBe(false)
  // On a computer it is only a file: nothing is committed or sent.
  expect(s.repo.ran.some(v => ['add', 'commit', 'push'].includes(v))).toBe(false)
})

test('a chat that changed nothing gets no note and costs nothing', async ($, on) => {
  const s = stage(on)
  await work($, { say: 'what does this do?' })
  await s.clock.advance(20 * MIN)
  expect(s.asks.length).toBe(0)
  expect(s.written.size).toBe(0)
})

test('new work moves the wait, and the same note is written again', async ($, on) => {
  const s = stage(on)
  await work($, { edits: [`${ROOT}/a.ts`] })
  await s.clock.advance(3 * MIN)
  await work($, { say: 'now the footer', edits: [`${ROOT}/b.ts`] })
  await s.clock.advance(3 * MIN)
  expect(s.asks.length).toBe(0)
  await s.clock.advance(2 * MIN)
  expect(s.asks.length).toBe(1)
  await s.clock.advance(30 * MIN)
  expect(s.asks.length).toBe(1)
  await work($, { say: 'and the header', edits: [`${ROOT}/c.ts`] })
  await s.clock.advance(5 * MIN)
  expect(s.asks.length).toBe(2)
  expect(s.asks[1].prompt.includes('<note_so_far>\n# Fix the sign-up button')).toBe(true)
  expect(s.written.size).toBe(1)
  expect([...s.written.values()][0]?.includes('- a.ts\n- b.ts\n- c.ts')).toBe(true)
})

const CLOUD = { env: { CLAUDE_CODE_REMOTE: 'true' } }

test("in a cloud chat the note is saved to that chat's own branch", async ($, on) => {
  const s = stage(on, CLOUD)
  await work($, { edits: [`${ROOT}/a.ts`] })
  s.repo.head = s.repo.remote = 'bbb'
  await s.clock.advance(5 * MIN)
  expect(s.repo.ran.filter(v => ['add', 'commit', 'push'].includes(v))).toEqual(['add', 'commit', 'push'])
  expect(s.repo.remote).toBe('note')
  // Its own save is not new work.
  await work($, { say: 'thanks' })
  await s.clock.advance(5 * MIN)
  expect(s.asks.length).toBe(1)
})

for (const [why, repo] of [
  ['on main', { branch: 'main' }],
  ['while work is not saved yet', { dirty: ['src/a.ts'] }],
  ['when the branch on GitHub is somewhere else', { remote: 'zzz' }],
  ['when the branch is not on GitHub', { remote: '' }],
] as const) {
  test(`in a cloud chat it only writes the file ${why}`, async ($, on) => {
    const s = stage(on, { ...CLOUD, repo: { ...repo, dirty: 'dirty' in repo ? [...repo.dirty] : [] } })
    await work($, { edits: [`${ROOT}/a.ts`] })
    await s.clock.advance(5 * MIN)
    expect(s.written.size).toBe(1)
    expect(s.repo.ran.some(v => ['add', 'commit', 'push'].includes(v))).toBe(false)
  })
}

test('with saveToGitHub off it only writes the file', { options: { saveToGitHub: false, folder: '../docs/log' } }, async ($, on) => {
  const s = stage(on, CLOUD)
  await work($, { edits: [`${ROOT}/a.ts`] })
  await s.clock.advance(5 * MIN)
  expect([...s.written.keys()][0]?.startsWith(`${ROOT}/docs/log/2026-12-24-`)).toBe(true)
  expect(s.repo.ran.includes('commit')).toBe(false)
})

test('/notes writes it now; /notes off stops the automatic ones', async ($, on) => {
  const s = stage(on)
  const run = (args: string) => $.command.run({ command: 'notes', args } as any)
  expect((await run('')).text).toBe('Nothing has been done in this chat yet.')
  await run('off')
  await work($, { edits: [`${ROOT}/a.ts`] })
  await s.clock.advance(10 * MIN)
  expect(s.asks.length).toBe(0)
  const out = await run('')
  expect(out.text?.startsWith('Written: notes/2026-12-24-fix-the-sign-up-button')).toBe(true)
  expect(s.written.size).toBe(1)
})

test('a key in the chat never reaches the model or the note', async ($, on) => {
  const s = stage(on, { reply: REPLY.replace('The tests pass.', 'Put in the key sk-abc123.') })
  await work($, { say: 'use sk-abc123', edits: [`${ROOT}/a.ts`] })
  await s.clock.advance(5 * MIN)
  expect(s.asks[0].prompt.includes('sk-abc123')).toBe(false)
  expect([...s.written.values()][0]?.includes('sk-abc123')).toBe(false)
})

test('an odd reply writes nothing', async ($, on) => {
  const s = stage(on, { reply: 'I would rather chat.' })
  await work($, { edits: [`${ROOT}/a.ts`] })
  await s.clock.advance(5 * MIN)
  expect(s.written.size).toBe(0)
})

test('a chat closed too soon still leaves a short note, without a model', async ($, on) => {
  const s = stage(on, { repo: { subjects: ['Fix the button on phones'], files: ['src/button.ts'] } })
  await work($, { edits: [`${ROOT}/src/button.ts`] })
  await $.session.end({ reason: 'prompt_input_exit', sessionId: 'abcd-1234', resume: {} } as any)
  expect(s.asks.length).toBe(0)
  const [[path, text] = ['', '']] = [...s.written]
  expect(path).toBe(`${ROOT}/notes/2026-12-24-chat-1234.md`)
  expect(text.includes('- Fix the button on phones')).toBe(true)
  expect(text.includes('- src/button.ts')).toBe(true)
})

test('outside a project there are no notes', async ($, on) => {
  const s = stage(on, { repo: null })
  await work($, { edits: [`${ROOT}/a.ts`] })
  await s.clock.advance(5 * MIN)
  expect(s.written.size).toBe(0)
  const out = await $.command.run({ command: 'notes', args: '' } as any)
  expect(out.text?.startsWith("This chat isn't in a project folder")).toBe(true)
})
