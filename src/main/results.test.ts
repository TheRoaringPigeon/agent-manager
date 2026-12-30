import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Session, SessionState } from '../shared/sessions'
import { Results } from './results'

const session = (state: SessionState, rest: Partial<Session> = {}): Session => ({
  sessionId: 'a', id: '0000000a', name: 'n', cwd: 'C:\\dev', state, live: true, archived: false, isNew: false,
  waitingFor: null, startedAt: null, subagents: [], ...rest
})
const LINGER = 5_000

let folder: string
let file: string
let focused: boolean
let results: Results
const create = (path: string | null = null) => new Results(path, LINGER, () => focused)
/** Whether the session is new after each read. */
const reads = (...states: SessionState[]) => states.map((state) => results.mark([session(state)])[0]!.isNew)

beforeEach(() => {
  vi.useFakeTimers()
  folder = mkdtempSync(join(tmpdir(), 'results-test-'))
  file = join(folder, 'new folder', 'seen.json')
  focused = true
  results = create()
})
afterEach(() => {
  vi.useRealTimers()
  rmSync(folder, { recursive: true })
})

describe('Results', () => {
  it('marks a session that finished or failed, until it does something else', () => {
    expect(reads('working', 'done', 'done', 'working', 'failed', 'blocked')).toEqual([false, true, true, false, true, false])
  })

  it('marks nothing that was finished when the app was first used', () => {
    expect(reads('done', 'done', 'working', 'done')).toEqual([false, false, false, true])
  })

  it('does not mark what the user stopped, or what is open in another terminal', () => {
    expect(reads('working', 'stopped')).toEqual([false, false])
    const elsewhere = { id: null }
    results.mark([session('working', elsewhere)])
    expect(results.mark([session('done', elsewhere)])[0]!.isNew).toBe(false)
  })

  it('marks a session first seen when it has finished', () => {
    results.mark([])
    expect(reads('done')).toEqual([true])
  })

  it('is seen once opened, and stays so', () => {
    reads('working', 'done')
    results.setViewing('0000000b')
    expect(reads('done')).toEqual([true])
    results.setViewing('0000000a')
    expect(reads('done')).toEqual([false])
    results.setViewing(null)
    vi.advanceTimersByTime(LINGER)
    expect(reads('done')).toEqual([false])
  })

  it('does not count an open session as seen while the user is in another program', () => {
    results.setViewing('0000000a')
    focused = false
    expect(reads('working', 'done')).toEqual([false, true])
    focused = true
    expect(reads('done')).toEqual([false])
  })

  it('counts a result listed just after leaving as seen, but not a later one', () => {
    reads('working')
    results.setViewing('0000000a')
    results.setViewing(null)
    vi.advanceTimersByTime(LINGER - 1)
    expect(reads('done', 'working')).toEqual([false, false])
    vi.advanceTimersByTime(1)
    expect(reads('done')).toEqual([true])
  })

  it('remembers after a restart, and notices what finished meanwhile', () => {
    results = create(file)
    results.mark([session('working'), session('done', { sessionId: 'b' }), session('working', { sessionId: 'c' })])
    results.mark([session('done'), session('done', { sessionId: 'b' }), session('working', { sessionId: 'c' })])
    results = create(file)
    expect(results.mark(['a', 'b', 'c'].map((sessionId) => session('done', { sessionId }))).map((s) => s.isNew)).toEqual([true, false, true])
  })

  it.each(['', '{}', 'null'])('starts afresh if the file holds %j', (content) => {
    const damaged = join(folder, 'seen.json')
    writeFileSync(damaged, content)
    results = create(damaged)
    expect(reads('done', 'working', 'done')).toEqual([false, false, true])
  })

  it('works on if it cannot save', () => {
    writeFileSync(join(folder, 'new folder'), '')
    results = create(file)
    expect(reads('working', 'done')).toEqual([false, true])
  })
})
