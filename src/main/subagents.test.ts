import { appendFileSync, mkdirSync, mkdtempSync, renameSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { nested } from '../shared/subagents'
import { lastActive, lastReply, parseTranscript, projectsFolder, readDetails, readSubagentOutput, readSubagents, readTitle, wasInterrupted } from './subagents'

let projects: string
let folder: string
const HOUR = 60 * 60_000

/** Writes what Claude Code 2.1.358 writes for a subagent, with invented content. */
function add(id: string, meta: object, { silentFor = 0, lines = [] as object[] } = {}) {
  writeFileSync(join(folder, `agent-${id}.meta.json`), JSON.stringify({ agentType: 'Explore', description: id, ...meta }))
  const transcript = join(folder, `agent-${id}.jsonl`)
  writeFileSync(transcript, lines.map((l) => JSON.stringify(l)).join('\n'))
  const at = new Date(Date.now() - silentFor)
  utimesSync(transcript, at, at)
}
const session = { sessionId: 's-1', live: true, waitingFor: null }
const states = async (changes: Partial<Parameters<typeof readSubagents>[0]> = {}) =>
  Object.fromEntries((await readSubagents({ ...session, ...changes }, projects)).map((s) => [s.id, s.state]))

beforeEach(() => {
  projects = mkdtempSync(join(tmpdir(), 'agent-manager-'))
  mkdirSync(join(projects, 'other-project'))
  folder = join(projects, 'C--dev-app', 's-1', 'subagents')
  mkdirSync(folder, { recursive: true })
})
afterEach(() => rmSync(projects, { recursive: true, force: true }))

it('looks for transcripts where Claude keeps them', () => {
  expect(projectsFolder({}, 'home')).toBe(join('home', '.claude', 'projects'))
  expect(projectsFolder({ CLAUDE_CONFIG_DIR: '' }, 'home')).toBe(join('home', '.claude', 'projects'))
  expect(projectsFolder({ CLAUDE_CONFIG_DIR: 'elsewhere' }, 'home')).toBe(join('elsewhere', 'projects'))
})

it('knows when a session last wrote to its transcript', async () => {
  expect(await lastActive('s-1', projects)).toBeNull()
  const path = join(projects, 'C--dev-app', 's-1.jsonl')
  writeFileSync(path, '{}')
  utimesSync(path, 1_000, 1_000)
  // Found at the first read after it appears.
  expect(await lastActive('s-1', projects)).toBe(1_000_000)
  utimesSync(path, 2_000, 2_000)
  expect(await lastActive('s-1', projects)).toBe(2_000_000)
  // Not even one read may take a transcript that was moved for a deleted one.
  const moved = join(projects, 'other-project', 's-1.jsonl')
  renameSync(path, moved)
  expect(await lastActive('s-1', projects)).toBe(2_000_000)
  renameSync(moved, path)
  expect(await lastActive('s-1', projects)).toBe(2_000_000)
  rmSync(path)
  expect(await lastActive('s-1', projects)).toBeNull()
  expect(await lastActive('../s-1', projects)).toBeNull()
})

describe('lastReply', () => {
  const write = (...lines: object[]) =>
    appendFileSync(join(projects, 'C--dev-app', 's-1.jsonl'), lines.map((l) => `${JSON.stringify(l)}\n`).join(''))
  const reply = (uuid: string) => ({ type: 'assistant', uuid, message: { content: [] } })

  it('changes with a new reply, and not with anything else', async () => {
    write({ type: 'user', uuid: 'u-1', message: { content: 'Say "assistant"' } })
    expect(await lastReply('s-1', projects)).toBeNull()
    write(reply('a-1'), reply('a-2'), { type: 'system', uuid: 's-1' })
    expect(await lastReply('s-1', projects)).toBe('a-2')
    write({ type: 'user', uuid: 'u-2' }, { type: 'last-prompt' })
    expect(await lastReply('s-1', projects)).toBe('a-2')
    write(reply('a-3'))
    expect(await lastReply('s-1', projects)).toBe('a-3')
  })

  it('finds one far from the end of a long transcript', async () => {
    write(reply('a-1'), ...Array.from({ length: 20 }, () => ({ type: 'user', message: { content: 'ü'.repeat(50_000) } })))
    expect(await lastReply('s-1', projects)).toBe('a-1')
  })

  it('ignores a line that is still being written', async () => {
    write(reply('a-1'))
    appendFileSync(join(projects, 'C--dev-app', 's-1.jsonl'), '{"type":"assistant","uuid":"a-2","mess')
    expect(await lastReply('s-1', projects)).toBe('a-1')
  })

  it('finds the first one, even if the details were read just before there was a transcript', async () => {
    expect(await readDetails('s-1', projects)).toEqual({ branch: null, model: null })
    write(reply('a-1'))
    expect(await lastReply('s-1', projects)).toBe('a-1')
  })

  it('is null without a transcript', async () => {
    expect(await lastReply('s-1', projects)).toBeNull()
    expect(await lastReply('../s-1', projects)).toBeNull()
  })
})

describe('wasInterrupted', () => {
  const write = (...lines: object[]) =>
    appendFileSync(join(projects, 'C--dev-app', 's-1.jsonl'), lines.map((l) => `${JSON.stringify(l)}\n`).join(''))
  const user = (content: unknown, rest = {}) => ({ type: 'user', message: { role: 'user', content }, ...rest })
  const block = (text: string) => [{ type: 'text', text }]
  const reply = { type: 'assistant', message: { content: block('Hello') } }
  const refused = user([{ type: 'tool_result', tool_use_id: 't', content: 'Rejected' }])

  it('is true until something is said after the interruption', async () => {
    write(user('Hi'), reply, refused)
    expect(await wasInterrupted('s-1', projects)).toBe(false)
    write(user(block('[Request interrupted by user for tool use]')))
    expect(await wasInterrupted('s-1', projects)).toBe(true)
    // What Claude writes by itself, also when it is stopped and resumed.
    write({ type: 'system', content: 'user' }, { type: 'last-prompt', lastPrompt: '"user"' }, { type: 'ai-title', aiTitle: '"assistant"' })
    expect(await wasInterrupted('s-1', projects)).toBe(true)
    write(user('Go on'))
    expect(await wasInterrupted('s-1', projects)).toBe(false)
    write(user('[Request interrupted by user]'))
    expect(await wasInterrupted('s-1', projects)).toBe(true)
    write(reply)
    expect(await wasInterrupted('s-1', projects)).toBe(false)
  })

  it('goes only by the session itself, not by its subagents', async () => {
    write(user(block('[Request interrupted by user]')), { ...reply, isSidechain: true })
    expect(await wasInterrupted('s-1', projects)).toBe(true)
    write(reply, user(block('[Request interrupted by user]'), { isSidechain: true }))
    expect(await wasInterrupted('s-1', projects)).toBe(false)
  })

  it('stays true after a command that Claude does not answer', async () => {
    write(user(block('[Request interrupted by user]')))
    write(user('<local-command-caveat>The command below was run directly</local-command-caveat>', { isMeta: true }))
    expect(await wasInterrupted('s-1', projects)).toBe(true)
    write(user('<command-name>/model</command-name>\n            <command-args>sonnet</command-args>'))
    expect(await wasInterrupted('s-1', projects)).toBe(true)
    write(user('<local-command-stdout>Set model to `Sonnet 5.6`</local-command-stdout>'))
    expect(await wasInterrupted('s-1', projects)).toBe(true)
    write(user('Go on'))
    expect(await wasInterrupted('s-1', projects)).toBe(false)
  })

  it('takes only what the message starts with', async () => {
    write(user('What does "[Request interrupted by user]" mean?'))
    expect(await wasInterrupted('s-1', projects)).toBe(false)
  })

  it('is false without a transcript', async () => {
    expect(await wasInterrupted('s-1', projects)).toBe(false)
    expect(await wasInterrupted('../s-1', projects)).toBe(false)
  })
})

describe('readDetails', () => {
  const write = (...lines: object[]) =>
    appendFileSync(join(projects, 'C--dev-app', 's-1.jsonl'), lines.map((l) => `${JSON.stringify(l)}\n`).join(''))
  const user = (gitBranch: string, content = 'Hi') => ({ type: 'user', gitBranch, message: { content } })
  const reply = (gitBranch: string, model: string) => ({ type: 'assistant', gitBranch, message: { model, content: [] } })

  it('follows the last branch and model', async () => {
    write(user('main'))
    expect(await readDetails('s-1', projects)).toEqual({ branch: 'main', model: null })
    write(reply('main', 'claude-opus-5-6'), user('feat/search'))
    expect(await readDetails('s-1', projects)).toEqual({ branch: 'feat/search', model: 'claude-opus-5-6' })
    write(reply('feat/search', 'claude-haiku-5-5'), { type: 'last-prompt' })
    expect(await readDetails('s-1', projects)).toEqual({ branch: 'feat/search', model: 'claude-haiku-5-5' })
  })

  it('takes neither from what Claude Code writes when there is none', async () => {
    write(reply('main', 'claude-opus-5-6'), reply('HEAD', '<synthetic>'))
    expect(await readDetails('s-1', projects)).toEqual({ branch: null, model: 'claude-opus-5-6' })
  })

  it('finds the model far from the end, and keeps it when more is written', async () => {
    const long = () => Array.from({ length: 10 }, () => user('main', 'x'.repeat(50_000)))
    write(reply('main', 'claude-opus-5-6'), ...long())
    expect(await readDetails('s-1', projects)).toEqual({ branch: 'main', model: 'claude-opus-5-6' })
    write(...long())
    expect(await readDetails('s-1', projects)).toEqual({ branch: 'main', model: 'claude-opus-5-6' })
  })

  it('knows nothing without a transcript', async () => {
    expect(await readDetails('s-1', projects)).toEqual({ branch: null, model: null })
    expect(await readDetails('../s-1', projects)).toEqual({ branch: null, model: null })
  })
})

describe('readTitle', () => {
  const write = (...lines: object[]) =>
    appendFileSync(join(projects, 'C--dev-app', 's-1.jsonl'), lines.map((l) => `${JSON.stringify(l)}\n`).join(''))

  it('finds the title once Claude has written one', async () => {
    expect(await readTitle('s-1', projects)).toBeNull()
    write({ type: 'user', message: { content: 'Not an "ai-title"' } })
    expect(await readTitle('s-1', projects)).toBeNull()
    write({ type: 'ai-title', aiTitle: 'First' }, { type: 'ai-title', aiTitle: 'Better' }, { type: 'ai-title' })
    expect(await readTitle('s-1', projects)).toBe('Better')
  })

  it('keeps the title it found, even if Claude writes another', async () => {
    write({ type: 'ai-title', aiTitle: 'Found' })
    expect(await readTitle('s-1', projects)).toBe('Found')
    write({ type: 'ai-title', aiTitle: 'Later' })
    expect(await readTitle('s-1', projects)).toBe('Found')
  })

  it('ignores a line that is still being written', async () => {
    appendFileSync(join(projects, 'C--dev-app', 's-1.jsonl'), '{"type":"ai-title","aiTi')
    expect(await readTitle('s-1', projects)).toBeNull()
  })

  it('does not look outside the projects folder', async () => {
    expect(await readTitle('../s-1', projects)).toBeNull()
  })
})

describe('readSubagents', () => {
  it('reads what each one is', async () => {
    add('a', { finished: true })
    add('b', { parentAgentId: 'a', agentType: undefined })
    const found = await readSubagents(session, projects)
    expect(found).toHaveLength(2)
    expect(found).toContainEqual({ id: 'a', parentId: null, type: 'Explore', description: 'a', state: 'finished' })
    expect(found).toContainEqual({ id: 'b', parentId: 'a', type: 'subagent', description: 'b', state: 'working' })
  })

  it('lists the oldest first', async () => {
    add('z', {})
    await new Promise((done) => setTimeout(done, 20))
    add('a', {})
    expect((await readSubagents(session, projects)).map((s) => s.id)).toEqual(['z', 'a'])
  })

  it('does not call an interrupted one working', async () => {
    add('new', {})
    add('old', {}, { silentFor: HOUR })
    expect(await states()).toEqual({ new: 'working', old: 'stopped' })
    expect(await states({ live: false })).toEqual({ new: 'stopped', old: 'stopped' })
  })

  it('knows that one may be waiting for permission, however long it is silent', async () => {
    add('silent', {}, { silentFor: HOUR })
    add('ended', { finished: true }, { silentFor: HOUR })
    expect(await states({ waitingFor: 'permission prompt' })).toEqual({ silent: 'working', ended: 'finished' })
    expect(await states({ waitingFor: 'input needed' })).toEqual({ silent: 'stopped', ended: 'finished' })
    expect(await states({ live: false, waitingFor: 'permission prompt' })).toEqual({ silent: 'stopped', ended: 'finished' })
  })

  it('knows that one waiting for its own subagent is still working', async () => {
    add('parent', {}, { silentFor: HOUR })
    add('child', { parentAgentId: 'parent' })
    expect(await states()).toEqual({ parent: 'working', child: 'working' })
  })

  it('skips broken files, and sessions with none', async () => {
    writeFileSync(join(folder, 'agent-x.meta.json'), '{"half')
    writeFileSync(join(folder, 'agent-y.meta.json'), 'null')
    expect(await states()).toEqual({})
    expect(await readSubagents({ ...session, sessionId: 's-2' }, projects)).toEqual([])
    expect(await readSubagents({ ...session, sessionId: '..' }, projects)).toEqual([])
    expect(await readSubagents(session, join(projects, 'missing'))).toEqual([])
  })
})

describe('subagent output', () => {
  const said = (type: string, content: unknown, rest = {}) => ({ type, message: { content }, ...rest })

  it('turns a transcript into steps', () => {
    const lines = [
      said('user', 'Do it'),
      { type: 'attachment', attachment: {} },
      said('user', 'A reminder', { isMeta: true }),
      said('assistant', [{ type: 'thinking', thinking: 'hm' }, { type: 'text', text: 'On it' }]),
      said('assistant', [{ type: 'tool_use', id: 't1', name: 'Bash', input: { command: 'dir' } }, { type: 'tool_use', id: 't2', name: 'Odd', input: { x: 1 } }]),
      said('user', [{ type: 'tool_result', tool_use_id: 't1', content: [{ type: 'text', text: 'no' }, { type: 'image' }], is_error: true }]),
      said('assistant', [{ type: 'tool_use', id: 't3', name: 'SubagentHandback', input: { message: 'Done' } }]),
      said('user', [{ type: 'tool_result', tool_use_id: 't3', content: 'ok' }])
    ]
    expect(parseTranscript(lines.map((l) => JSON.stringify(l)).join('\n') + '\n{"type":"assist')).toEqual([
      { kind: 'task', text: 'Do it' },
      { kind: 'text', text: 'On it' },
      { kind: 'tool', name: 'Bash', summary: 'dir', result: 'no\n[image]', failed: true },
      { kind: 'tool', name: 'Odd', summary: '{"x":1}', result: null, failed: false },
      { kind: 'report', text: 'Done' }
    ])
  })

  it('is read again only when it has grown', async () => {
    add('a', {}, { lines: [said('user', 'Dó it')] })
    const first = await readSubagentOutput('s-1', 'a', -1, projects)
    expect(first?.entries).toHaveLength(1)
    expect(await readSubagentOutput('s-1', 'a', first!.size, projects)).toBeNull()
    appendFileSync(join(folder, 'agent-a.jsonl'), '\n' + JSON.stringify(said('assistant', [{ type: 'text', text: 'On it' }])))
    expect((await readSubagentOutput('s-1', 'a', first!.size, projects))?.entries).toHaveLength(2)
    await expect(readSubagentOutput('s-1', '../agent-a', -1, projects)).rejects.toThrow()
  })
})

it('puts subagents under the one that started them', () => {
  const make = (id: string, parentId: string | null) => ({ id, parentId, type: 't', description: id, state: 'finished' as const })
  const list = [make('a', null), make('b', null), make('c', 'a'), make('d', 'c'), make('e', 'gone')]
  expect(nested(list).map(({ subagent, depth }) => `${depth}${subagent.id}`)).toEqual(['0a', '1c', '2d', '0b', '0e'])
})
