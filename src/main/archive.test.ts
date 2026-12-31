import { mkdirSync, mkdtempSync, readFileSync, renameSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Session, Snapshot } from '../shared/sessions'
import { Archive } from './archive'
import { SessionWatcher } from './watcher'

const session = (sessionId: string, live = false): Session => ({
  sessionId, id: null, name: 'n', cwd: 'C:\\dev', state: 'done', live, archived: false, isNew: false, waitingFor: null, startedAt: null, branch: null, model: null, hasConversation: true, subagents: []
})
const reads = (...sessions: Session[]) => async (): Promise<Snapshot> => ({ ok: true, sessions })
const archivedIn = (snapshot: Snapshot) => snapshot.ok && snapshot.sessions.filter((s) => s.archived).map((s) => s.sessionId)

let folder: string
let file: string
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'archive-test-'))
  file = join(folder, 'new folder', 'archive.json')
})
afterEach(() => rmSync(folder, { recursive: true }))

describe('Archive', () => {
  it('remembers archived sessions after a restart', async () => {
    new Archive(file).set('a', true)
    new Archive(file).set('b', true)
    const archive = new Archive(file)
    archive.set('a', false)
    expect(archivedIn(await new Archive(file).read(reads(session('a'), session('b'))))).toEqual(['b'])
  })

  it('puts a session that runs again back on the board for good', async () => {
    const archive = new Archive(file)
    archive.set('a', true)
    expect(archivedIn(await archive.read(reads(session('a', true))))).toEqual([])
    expect(archivedIn(await new Archive(file).read(reads(session('a'))))).toEqual([])
  })

  it('puts back a session that ran and stopped while the app was closed', async () => {
    new Archive(file).set('ran', true)
    new Archive(file).set('rested', true)
    new Archive(file).set('settling', true)
    new Archive(file).set('silent', true)
    const now = Date.now()
    const active: Record<string, number> = { ran: now + 60_000, rested: now - 60_000, settling: now + 2_000 }
    const lastActive = vi.fn(async (id: string) => active[id] ?? null)
    const all = reads(...['ran', 'rested', 'settling', 'silent', 'other'].map((id) => session(id)))
    const archive = new Archive(file, lastActive)
    expect(archivedIn(await archive.read(all))).toEqual(['rested', 'settling', 'silent'])
    expect(archivedIn(await new Archive(file).read(all))).toEqual(['rested', 'settling', 'silent'])
    // One on the board is not looked up.
    expect(lastActive.mock.calls.flat().sort()).toEqual(['ran', 'rested', 'settling', 'silent'])
  })

  it('puts back a session that ran and stopped between two reads', async () => {
    let active = Date.now() - 60_000
    const archive = new Archive(file, async () => active)
    archive.set('a', true)
    const read = async () => archivedIn(await archive.read(reads(session('a'))))
    expect([await read(), await read()]).toEqual([['a'], ['a']])
    active = Date.now() + 60_000
    expect(await read()).toEqual([])
    expect(archivedIn(await new Archive(file).read(reads(session('a'))))).toEqual([])
  })

  it('looks again after a failed read, and keeps one archived again meanwhile', async () => {
    new Archive(file).set('a', true)
    let archive: Archive
    archive = new Archive(file, async () => {
      const active = Date.now() + 60_000
      vi.setSystemTime(active + 1)
      archive.set('a', true)
      return active
    })
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      await archive.read(async () => ({ ok: false, error: 'list-failed', detail: 'x' }))
      expect(archivedIn(await archive.read(reads(session('a'))))).toEqual(['a'])
      expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ a: Date.now() })
    } finally {
      vi.useRealTimers()
    }
  })

  it('reads a list saved by an older version, and counts from now', async () => {
    new Archive(file).set('x', true)
    writeFileSync(file, '["a"]')
    const before = Date.now()
    expect(archivedIn(await new Archive(file, async () => before - 1).read(reads(session('a'))))).toEqual(['a'])
    expect(JSON.parse(readFileSync(file, 'utf8')).a).toBeGreaterThanOrEqual(before)
    // From then on it is noticed.
    expect(archivedIn(await new Archive(file, async () => before + 60_000).read(reads(session('a'))))).toEqual([])
  })

  it('ignores a read that began before the session was archived', async () => {
    const archive = new Archive(file)
    const snapshot = await archive.read(async () => {
      archive.set('a', true)
      return { ok: true, sessions: [session('a', true)] }
    })
    expect(archivedIn(snapshot)).toEqual(['a'])
  })

  it('starts empty if its file is damaged, and keeps the file', async () => {
    new Archive(file).set('a', true)
    for (const damaged of ['["a"', '{"a":"x"}', 'null']) {
      writeFileSync(file, damaged)
      expect(archivedIn(await new Archive(file).read(reads(session('a'))))).toEqual([])
      expect(readFileSync(`${file}.damaged`, 'utf8')).toBe(damaged)
    }
  })

  it('never replaces a list that it could not read', async () => {
    new Archive(file).set('a', true)
    // A folder in its place cannot be read as a file, much like one that another program has locked.
    renameSync(file, `${file}.aside`)
    mkdirSync(file)
    const archive = new Archive(file)
    expect(archivedIn(await archive.read(reads(session('a'), session('b'))))).toEqual([])
    expect(() => archive.set('b', true)).toThrow('cannot be read right now')

    rmdirSync(file)
    renameSync(`${file}.aside`, file)
    expect(archivedIn(await archive.read(reads(session('a'), session('b'))))).toEqual(['a'])
    archive.set('b', true)
    expect(archivedIn(await new Archive(file).read(reads(session('a'), session('b'))))).toEqual(['a', 'b'])
  })

  it('changes nothing if it cannot save', async () => {
    writeFileSync(join(folder, 'not a folder'), '')
    const archive = new Archive(join(folder, 'not a folder', 'archive.json'))
    expect(() => archive.set('a', true)).toThrow()
    expect(archivedIn(await archive.read(reads(session('a'))))).toEqual([])
  })

  it('saves nothing without a file, and passes on failed reads', async () => {
    const archive = new Archive(null)
    archive.set('a', true)
    expect(archivedIn(await archive.read(reads(session('a'))))).toEqual(['a'])
    const failed: Snapshot = { ok: false, error: 'list-failed', detail: 'x' }
    expect(await archive.read(async () => failed)).toBe(failed)
  })
})

it('reports an archived session without waiting for a read', async () => {
  const onChange = vi.fn()
  const watcher = new SessionWatcher(reads(session('a'), session('b')), onChange, () => 60_000)
  watcher.start()
  await vi.waitFor(() => expect(onChange).toHaveBeenCalledOnce())
  watcher.setArchived('a', true)
  watcher.stop()
  expect(archivedIn(onChange.mock.lastCall![0])).toEqual(['a'])
  expect(watcher.sessions.map((s) => s.archived)).toEqual([true, false])
})
