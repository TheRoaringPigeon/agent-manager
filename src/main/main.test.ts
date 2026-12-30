import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { delimiter, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Snapshot } from '../shared/sessions'
import { failureDetail, findClaude } from './claude'
import { parseSessions } from './parse'
import { SessionWatcher } from './watcher'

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
      ...base, id: 'abc12345', state: 'blocked', waitingFor: 'permission prompt', startedAt: 1_700_000_000_000
    }])
  })

  it('reads a terminal session, which has no id', () => {
    const raw = { ...base, kind: 'interactive', startedAt: 1_700_000_000_000, status: 'busy' }
    expect(parseSessions(JSON.stringify([raw]))).toEqual([{
      ...base, id: null, state: 'working', waitingFor: null, startedAt: 1_700_000_000_000
    }])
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
