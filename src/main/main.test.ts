import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Session, Snapshot } from '../shared/sessions'
import { claudeBackend, failureDetail, findClaude } from './claude'
import { parseSessions } from './parse'
import { SessionWatcher } from './watcher'

// `promisify(execFile)` returns a promise that also has the child process on it.
const execFile = vi.hoisted(() => vi.fn())
vi.mock('node:child_process', () => ({
  execFile: Object.assign(() => {}, {
    [Symbol.for('nodejs.util.promisify.custom')]: (...args: unknown[]) => Object.assign(execFile(...args), { child: {} })
  })
}))

const { lastActive, readDetails, readSubagents, readTitle, wasInterrupted } = vi.hoisted(() => ({ lastActive: vi.fn(), readDetails: vi.fn(), readSubagents: vi.fn(), readTitle: vi.fn(), wasInterrupted: vi.fn() }))
vi.mock('./subagents', () => ({ lastActive, readDetails, readSubagents, readTitle, wasInterrupted, readSubagentOutput: vi.fn(), lastReply: vi.fn() }))

const base = { sessionId: 's', cwd: 'C:\\dev\\app', name: 'n' }
const stateOf = (raw: object) => parseSessions(JSON.stringify([{ ...base, ...raw }]))[0]?.state

describe('parseSessions', () => {
  it('reads the states seen from Claude Code 2.1.358', () => {
    expect(stateOf({ status: 'busy', state: 'working' })).toBe('working')
    expect(stateOf({ status: 'waiting', state: 'blocked' })).toBe('blocked')
    expect(stateOf({ status: 'idle', state: 'done' })).toBe('done')
    expect(stateOf({ state: 'stopped' })).toBe('stopped')
  })

  it('falls back to status for sessions in a normal terminal', () => {
    expect(stateOf({ status: 'busy' })).toBe('working')
    expect(stateOf({ status: 'idle' })).toBe('done')
  })

  it('assumes how failed sessions and waiting terminals look, which has not been observed', () => {
    expect(stateOf({ state: 'failed' })).toBe('failed')
    expect(stateOf({ status: 'waiting' })).toBe('blocked')
  })

  it('reads every field of a background session', () => {
    const raw = {
      ...base, id: 'abc12345', kind: 'background', startedAt: 1_700_000_000_000,
      status: 'waiting', state: 'blocked', waitingFor: 'permission prompt'
    }
    expect(parseSessions(JSON.stringify([raw]))).toEqual([{
      ...base, id: 'abc12345', state: 'blocked', idle: false, live: true, archived: false, isNew: false, waitingFor: 'permission prompt', startedAt: 1_700_000_000_000, branch: null, model: null, hasConversation: true, subagents: []
    }])
  })

  it('reads a terminal session, which has no id', () => {
    const raw = { ...base, kind: 'interactive', startedAt: 1_700_000_000_000, status: 'busy' }
    expect(parseSessions(JSON.stringify([raw]))).toEqual([{
      ...base, id: null, state: 'working', idle: false, live: true, archived: false, isNew: false, waitingFor: null, startedAt: 1_700_000_000_000, branch: null, model: null, hasConversation: true, subagents: []
    }])
  })

  describe('with a conversation listed more than once', () => {
    const background = { ...base, id: 'abc12345', state: 'done' }
    const terminal = (status?: string) => ({ ...base, kind: 'interactive', status })
    const shown = (...raw: object[]) => parseSessions(JSON.stringify(raw)).map((s) => [s.id, s.state])

    it('gives the terminal that needs the user most, in any order', () => {
      const [idle, busy, waiting] = [terminal('idle'), terminal('busy'), terminal('waiting')]
      for (const list of [[background, idle, waiting, busy], [waiting, busy, idle, background]]) expect(shown(...list)).toEqual([[null, 'blocked']])
      expect(shown(background, idle, busy)).toEqual([[null, 'working']])
      expect(shown(background, terminal(), idle)).toEqual([[null, 'done']])
      expect(shown(background, terminal())).toEqual([[null, 'unknown']])
    })

    it('gives the background session while it runs, because it can be opened', () => {
      expect(shown(terminal('waiting'), { ...background, status: 'idle' })).toEqual([['abc12345', 'done']])
    })

    it('keeps other conversations, and the order', () => {
      const other = { ...base, sessionId: 't', id: 'def12345', state: 'failed' }
      expect(shown(background, other, terminal('busy'))).toEqual([[null, 'working'], ['def12345', 'failed']])
    })
  })

  it('tells a session whose process ended from one that is just starting', () => {
    const now = 1_700_000_000_000
    const live = (raw: object, age = 3_600_000) => parseSessions(JSON.stringify([{ ...base, startedAt: now - age, ...raw }]), now)[0]?.live
    expect(live({ state: 'done', status: 'idle' })).toBe(true)
    expect(live({ state: 'done' })).toBe(false)
    expect(live({ state: 'stopped' })).toBe(false)
    for (const state of ['working', 'blocked']) {
      expect(live({ state, status: 'idle' })).toBe(true)
      expect(live({ state }, 2_000)).toBe(true)
      expect(live({ state })).toBe(false)
      expect(live({ state, startedAt: undefined })).toBe(false)
    }
    expect(live({ state: 'stopped' }, 2_000)).toBe(false)
  })

  it('waits for the status of a terminal that is just starting', () => {
    const now = 1_700_000_000_000
    const shown = (...raw: object[]) => parseSessions(JSON.stringify(raw), now).map((s) => [s.id, s.state])
    const background = { ...base, id: 'abc12345', state: 'done', startedAt: now - 3_600_000 }
    const terminal = (age: number, rest = {}) => ({ ...base, kind: 'interactive', startedAt: now - age, ...rest })
    expect(shown(background, terminal(500))).toEqual([['abc12345', 'done']])
    expect(shown(terminal(500))).toEqual([])
    // If Claude ever renames the status, sessions must not vanish for good.
    expect(shown(terminal(60_000))).toEqual([[null, 'unknown']])
    expect(shown(terminal(500, { startedAt: undefined }))).toEqual([[null, 'unknown']])
    expect(shown(background, terminal(500, { status: 'something-new' }))).toEqual([[null, 'unknown']])
  })

  it('keeps sessions with a new or missing state', () => {
    expect(stateOf({ state: 'something-new' })).toBe('unknown')
    expect(stateOf({ state: 'constructor' })).toBe('unknown')
    expect(stateOf({})).toBe('unknown')
  })

  it('skips broken entries and rejects output that is not a list', () => {
    expect(parseSessions('[null, 3, {"name":"no id"}]')).toEqual([])
    expect(() => parseSessions('{}')).toThrow()
    expect(() => parseSessions('not json')).toThrow()
  })
})

describe('findClaude', () => {
  let root: string
  const folder = (name: string, ...files: string[]) => {
    const path = join(root, name)
    mkdirSync(path, { recursive: true })
    for (const file of files) writeFileSync(join(path, file), '')
    return path
  }
  beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'agent-manager-')) })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('prefers the exe even when a shim comes first', () => {
    const shim = folder('npm', 'claude.cmd')
    const native = folder('native', 'claude.exe')
    expect(findClaude([shim, native].join(delimiter), root)).toEqual({ path: join(native, 'claude.exe') })
  })

  it('reports a lone shim instead of using it', () => {
    expect(findClaude(folder('npm', 'claude.cmd'), root)).toMatchObject({ error: 'claude-shim-only' })
  })

  it('checks the native install folder, then reports not found', () => {
    expect(findClaude('', root)).toMatchObject({ error: 'claude-not-found' })
    folder('.local/bin', 'claude.exe')
    expect(findClaude('', root)).toHaveProperty('path')
  })
})

describe('claudeBackend', () => {
  let root: string
  let exe: string
  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'agent-manager-'))
    exe = join(root, 'claude.exe')
    writeFileSync(exe, '')
    vi.stubEnv('PATH', root)
    execFile.mockReset()
  })
  afterEach(() => {
    vi.unstubAllEnvs()
    rmSync(root, { recursive: true, force: true })
  })

  it('lists sessions with the subagents, branch and model of each', async () => {
    const subagent = { id: 'a', parentId: null, type: 'Explore', description: 'Look', state: 'working' }
    readSubagents.mockImplementation(async ({ sessionId }) => (sessionId === 'with' ? [subagent] : []))
    readDetails.mockImplementation(async (sessionId) => (sessionId === 'with' ? { branch: 'main', model: 'claude-opus-5-6' } : { branch: null, model: null }))
    execFile.mockResolvedValue({ stdout: JSON.stringify([{ ...base, sessionId: 'with' }, { ...base, sessionId: 'without' }]) })
    expect(await claudeBackend.readSessions()).toMatchObject({
      ok: true,
      sessions: [
        { sessionId: 'with', branch: 'main', model: 'claude-opus-5-6', subagents: [subagent] },
        { sessionId: 'without', branch: null, model: null, subagents: [] }
      ]
    })
    expect(execFile).toHaveBeenCalledExactlyOnceWith(exe, ['agents', '--json', '--all'], expect.anything())
  })

  it('says whether Claude still has the conversation', async () => {
    readSubagents.mockResolvedValue([])
    lastActive.mockImplementation(async (sessionId) => (sessionId === 'kept' ? 1_700_000_000_000 : null))
    execFile.mockResolvedValue({ stdout: JSON.stringify([{ ...base, sessionId: 'kept' }, { ...base, sessionId: 'deleted' }]) })
    expect(await claudeBackend.readSessions()).toMatchObject({ sessions: [{ hasConversation: true }, { hasConversation: false }] })
  })

  it('shows an interrupted session as stopped, although Claude lists it as working', async () => {
    readSubagents.mockResolvedValue([])
    wasInterrupted.mockImplementation(async (sessionId) => sessionId.startsWith('interrupted'))
    const listed = async (sessionId: string, raw: object) => {
      execFile.mockResolvedValue({ stdout: JSON.stringify([{ ...base, id: 'a1b2c3d4', sessionId, ...raw }]) })
      const result = await claudeBackend.readSessions()
      return result.ok && result.sessions[0]
    }
    const idle = { state: 'working', status: 'idle' }
    // It still has a process, so it can be stopped and not archived.
    expect(await listed('interrupted', idle)).toMatchObject({ state: 'stopped', live: true })
    expect(await listed('interrupted', idle)).not.toHaveProperty('idle')
    // Its process is starting or has ended.
    expect(await listed('interrupted', { state: 'working' })).toMatchObject({ state: 'stopped', live: false })
    // This one waits for a wakeup that it scheduled.
    expect(await listed('waiting', idle)).toMatchObject({ state: 'working' })
    // The next message is not in the transcript yet.
    expect(await listed('interrupted', { state: 'working', status: 'busy' })).toMatchObject({ state: 'working' })
    expect(await listed('interrupted', { state: 'working', status: 'something-new' })).toMatchObject({ state: 'working' })
    for (const state of ['done', 'failed', 'blocked']) expect(await listed('interrupted', { state, status: 'idle' })).toMatchObject({ state })
  })

  it('looks for a title only when Claude has not named the session', async () => {
    readSubagents.mockResolvedValue([])
    readTitle.mockImplementation(async (sessionId) => (sessionId === 'untitled' ? null : 'Title'))
    const { name, ...unnamed } = base
    execFile.mockResolvedValue({ stdout: JSON.stringify([
      { ...unnamed, sessionId: 'unnamed' },
      { ...base, sessionId: 'named-by-id', id: 'a1b2c3d4', name: 'a1b2c3d4' },
      { ...unnamed, sessionId: 'untitled' },
      { ...base, sessionId: 'named', id: 'b1b2c3d4' }
    ]) })
    expect(await claudeBackend.readSessions()).toMatchObject({
      ok: true,
      sessions: [{ name: 'Title' }, { name: 'Title' }, { name: 'Untitled session' }, { name }]
    })
    expect(readTitle.mock.calls).toEqual([['unnamed'], ['named-by-id'], ['untitled']])
  })

  it('attaches to a session by id', () => {
    expect(claudeBackend.attachCommand('a1b2c3d4')).toEqual({ file: exe, args: ['attach', 'a1b2c3d4'] })
  })

  it('asks about trust in the folder itself', () => {
    expect(claudeBackend.trustCommand('C:\\dev\\app')).toEqual({ file: exe, args: ['/exit'], cwd: 'C:\\dev\\app' })
  })

  it('starts a session in the chosen folder', async () => {
    execFile.mockResolvedValue({ stdout: '  claude attach a1b2c3d4    open in this terminal' })
    expect(await claudeBackend.startSession('C:\\dev\\app', false)).toEqual({ ok: true, id: 'a1b2c3d4' })
    expect(execFile).toHaveBeenCalledExactlyOnceWith(exe, ['--bg'], expect.objectContaining({ cwd: 'C:\\dev\\app' }))
  })

  it('starts a session with remote control if asked', async () => {
    execFile.mockResolvedValue({ stdout: '  claude attach a1b2c3d4    open in this terminal' })
    expect(await claudeBackend.startSession('C:\\dev\\app', true)).toEqual({ ok: true, id: 'a1b2c3d4' })
    expect(execFile).toHaveBeenCalledExactlyOnceWith(exe, ['--bg', '--remote-control'], expect.anything())
  })

  it('stops a session by id', async () => {
    execFile.mockResolvedValue({ stdout: '' })
    expect(await claudeBackend.stopSession('a1b2c3d4')).toEqual({ ok: true })
    expect(execFile).toHaveBeenCalledExactlyOnceWith(exe, ['stop', 'a1b2c3d4'], expect.anything())
  })

  it('reports what Claude said went wrong', async () => {
    const fails = (stderr: string) => execFile.mockImplementation(async () => {
      throw Object.assign(new Error('Command failed: claude.exe'), { stderr: `${stderr}\n` })
    })
    const refused = { ok: false, detail: 'Workspace not trusted. Run `claude` in C:\\dev\\app once and accept the trust prompt, then retry.' }
    fails(refused.detail)
    expect(await claudeBackend.startSession('C:\\dev\\app', false)).toEqual({ ...refused, untrusted: true })
    expect(await claudeBackend.stopSession('a1b2c3d4')).toEqual(refused)
    // The trust prompt cannot help in the home folder.
    const home = 'Workspace not trusted. The home directory is trusted one session at a time — start this from an interactive terminal there, or from a project directory.'
    fails(home)
    expect(await claudeBackend.startSession('C:\\Users\\someone', false)).toEqual({ ok: false, detail: home, untrusted: false })
    execFile.mockRejectedValue(new Error('Something else'))
    expect(await claudeBackend.startSession('C:\\dev\\app', false)).toEqual({ ok: false, detail: 'Something else', untrusted: false })
  })
})

describe('failureDetail', () => {
  it('says when Claude timed out, and otherwise keeps the message', () => {
    const failed = (killed: boolean) => Object.assign(new Error('Command failed: claude.exe'), { killed })
    expect(failureDetail(failed(true))).toBe('Claude did not answer within 15 seconds.')
    expect(failureDetail(failed(false))).toBe('Command failed: claude.exe')
  })
})

describe('SessionWatcher', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('reports only changes, and nothing after stop', async () => {
    const failed: Snapshot = { ok: false, error: 'list-failed', detail: 'x' }
    let result: Snapshot = { ok: true, sessions: [] }
    const read = vi.fn(async () => result)
    const onChange = vi.fn()
    const watcher = new SessionWatcher(read, onChange, () => 100)
    watcher.start()
    await vi.advanceTimersByTimeAsync(250)
    expect(read).toHaveBeenCalledTimes(3)
    expect(onChange).toHaveBeenCalledTimes(1)
    result = failed
    await vi.advanceTimersByTimeAsync(100)
    expect(onChange).toHaveBeenLastCalledWith(failed)
    watcher.stop()
    await vi.advanceTimersByTimeAsync(500)
    expect(read).toHaveBeenCalledTimes(4)
  })

  it('keeps the sessions of the last good read while reads fail', async () => {
    const sessions = parseSessions(JSON.stringify([base]))
    const read = vi.fn(async (): Promise<Snapshot> => ({ ok: false, error: 'list-failed', detail: 'x' }))
    read.mockResolvedValueOnce({ ok: true, sessions })
    const watcher = new SessionWatcher(read, () => {}, () => 100)
    watcher.start()
    await vi.advanceTimersByTimeAsync(150)
    expect(watcher.latest).toMatchObject({ ok: false })
    expect(watcher.sessions).toEqual(sessions)
    watcher.stop()
  })

  it('leaves the list alone before the first read', () => {
    const watcher = new SessionWatcher(async () => ({ ok: true, sessions: [] }), () => {}, () => 100)
    const change = vi.fn((sessions: Session[]) => sessions)
    watcher.update(change)
    expect(change).not.toHaveBeenCalled()
  })

  it('refreshes early while waiting, then keeps the normal pace', async () => {
    const read = vi.fn(async (): Promise<Snapshot> => ({ ok: true, sessions: [] }))
    const watcher = new SessionWatcher(read, () => {}, () => 100)
    watcher.start()
    await vi.advanceTimersByTimeAsync(50)
    watcher.refresh()
    expect(read).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(99)
    expect(read).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(1)
    expect(read).toHaveBeenCalledTimes(3)
    watcher.stop()
  })

  it('ignores a refresh during a read, so there is only one loop', async () => {
    // Each read takes 50 ms, then the wait is 100 ms.
    const read = vi.fn(() => new Promise<Snapshot>((done) => setTimeout(() => done({ ok: true, sessions: [] }), 50)))
    const watcher = new SessionWatcher(read, () => {}, () => 100)
    watcher.start()
    watcher.refresh()
    expect(read).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(160)
    expect(read).toHaveBeenCalledTimes(2)
    watcher.refresh()
    await vi.advanceTimersByTimeAsync(130)
    expect(read).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(10)
    expect(read).toHaveBeenCalledTimes(3)
    watcher.stop()
  })

  it('ignores a refresh after stop', async () => {
    const read = vi.fn(async (): Promise<Snapshot> => ({ ok: true, sessions: [] }))
    const watcher = new SessionWatcher(read, () => {}, () => 100)
    watcher.start()
    await vi.advanceTimersByTimeAsync(50)
    watcher.stop()
    watcher.refresh()
    await vi.advanceTimersByTimeAsync(500)
    expect(read).toHaveBeenCalledTimes(1)
  })
})
