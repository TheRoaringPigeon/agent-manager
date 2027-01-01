import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FIRST_PREFERENCES } from '../shared/preferences'
import { CHANNELS, TRUST_TERMINAL, type Session, type Snapshot } from '../shared/sessions'
import { addActions } from './actions'
import { parseStartedId } from './parse'

type Handler = (event: unknown, ...args: unknown[]) => unknown

const listed: Session = {
  sessionId: 's', id: '0000000a', name: 'n', cwd: 'C:\\dev\\app', state: 'done', live: true, archived: false, isNew: false, waitingFor: null, startedAt: null, branch: null, model: null, hasConversation: true,
  subagents: [{ id: 'a1', parentId: null, type: 'Explore', description: 'd', state: 'working' }]
}
// The latest read failed, but folders from the last good one still count.
const failed: Snapshot = { ok: false, error: 'list-failed', detail: 'x' }
const size = { cols: 80, rows: 24 }

let handlers: Map<string, Handler>
const backend = {
  readSessions: vi.fn(),
  attachCommand: vi.fn((id: string) => ({ file: 'claude.exe', args: ['attach', id] })),
  trustCommand: vi.fn((cwd: string) => ({ file: 'claude.exe', args: ['/exit'], cwd })),
  startSession: vi.fn(async () => ({ ok: true as const, id: '0000000b' })),
  stopSession: vi.fn(async () => ({ ok: true as const })),
  lastActive: vi.fn(async () => null),
  lastReply: vi.fn(async () => null),
  readSubagentOutput: vi.fn(async () => null)
}
const ides = { list: () => [{ id: 'vscode', name: 'VS Code' }], open: vi.fn(async () => ({ ok: true as const })) }
const findRepository = vi.fn(async () => ({ site: 'GitHub', url: 'https://github.com/me/app', showsBranch: false }))
const openPage = vi.fn(async () => {})
const terminal = { open: vi.fn(() => ({ ok: true as const })), end: vi.fn(), write: vi.fn(), resize: vi.fn(), close: vi.fn() }
const refresh = vi.fn()
const archive = { set: vi.fn() }
const appearance = { palette: 'nord', animation: 'tide', rotate: true } as const
const preferences = { ...FIRST_PREFERENCES, remoteControl: true }
const settings = { alerts: true, setAlerts: vi.fn(), appearance, setAppearance: vi.fn(), preferences, setPreferences: vi.fn() }
const onPalette = vi.fn()
const onViewing = vi.fn()
const onResume = vi.fn()
const watcher = { latest: failed as Snapshot, sessions: [listed], refresh, setArchived: vi.fn(), start: vi.fn() }
const updates = { check: vi.fn(async () => '0.2.0'), checkAgain: vi.fn(async () => ({ ok: true as const, version: null })), install: vi.fn(async () => ({ ok: true as const })) }
const call = (channel: string, ...args: unknown[]) => handlers.get(channel)!({}, ...args)

beforeEach(() => {
  vi.clearAllMocks()
  handlers = new Map()
  watcher.latest = failed
  watcher.sessions = [listed]
  const add = ((channel: string, handler: Handler) => { handlers.set(channel, handler) }) as never
  addActions({ handle: add, on: add }, {
    backend, archive, ides, findRepository, openPage, settings, terminal, updates, version: '1.2.3', watcher, onViewing, onPalette, onResume, chooseFolder: async () => 'C:\\dev\\chosen'
  })
})

describe('actions', () => {
  it('reads sessions only once the board asks, not during the question about an update', async () => {
    expect(await call(CHANNELS.updateCheck)).toBe('0.2.0')
    expect(watcher.start).not.toHaveBeenCalled()
    expect(call(CHANNELS.get)).toBe(failed)
    expect(watcher.start).toHaveBeenCalledTimes(1)
  })

  it('starts sessions only in listed or chosen folders', async () => {
    expect(await call(CHANNELS.start, 'C:\\dev\\chosen')).toMatchObject({ ok: false })
    expect(backend.startSession).not.toHaveBeenCalled()
    await call(CHANNELS.chooseFolder)
    expect(await call(CHANNELS.start, 'C:\\dev\\chosen')).toEqual({ ok: true, id: '0000000b' })
    expect(await call(CHANNELS.start, listed.cwd)).toMatchObject({ ok: true })
    expect(backend.startSession).toHaveBeenLastCalledWith(listed.cwd, true)
    expect(refresh).toHaveBeenCalledTimes(2)
  })

  it('checks and saves how the app looks', () => {
    expect(call(CHANNELS.appearanceGet)).toEqual(appearance)
    for (const bad of [null, 'nord', {}, { palette: 'x' }]) expect(call(CHANNELS.appearanceSet, bad)).toMatchObject({ ok: false })
    expect(settings.setAppearance).not.toHaveBeenCalled()
    expect(call(CHANNELS.appearanceSet, { animation: 'tide', day: 'x' })).toEqual({ ok: true, appearance })
    expect(settings.setAppearance).toHaveBeenCalledWith({ animation: 'tide' })
    expect(onPalette).not.toHaveBeenCalled()
    call(CHANNELS.appearanceSet, { palette: 'nord' })
    expect(onPalette).toHaveBeenCalledWith('nord')
    settings.setAppearance.mockImplementationOnce(() => { throw new Error('disk full') })
    expect(call(CHANNELS.appearanceSet, { palette: 'dark' })).toEqual({ ok: false, detail: 'disk full' })
    expect(onPalette).toHaveBeenCalledTimes(1)
  })

  it('checks and saves the choice about alerts', () => {
    expect(call(CHANNELS.alertsGet)).toBe(true)
    expect(call(CHANNELS.alertsSet, 'no')).toMatchObject({ ok: false })
    expect(settings.setAlerts).not.toHaveBeenCalled()
    expect(call(CHANNELS.alertsSet, false)).toEqual({ ok: true })
    expect(settings.setAlerts).toHaveBeenCalledWith(false)
    settings.setAlerts.mockImplementationOnce(() => { throw new Error('disk full') })
    expect(call(CHANNELS.alertsSet, true)).toEqual({ ok: false, detail: 'disk full' })
  })

  it('checks and saves the other settings', () => {
    expect(call(CHANNELS.preferencesGet)).toEqual(preferences)
    for (const bad of [null, 14, {}, { terminalSize: 500 }, { remoteControl: 'yes' }]) expect(call(CHANNELS.preferencesSet, bad)).toMatchObject({ ok: false })
    expect(settings.setPreferences).not.toHaveBeenCalled()
    expect(call(CHANNELS.preferencesSet, { terminalSize: 18, alertFailed: 'no', other: 1 })).toEqual({ ok: true })
    expect(settings.setPreferences).toHaveBeenCalledExactlyOnceWith({ terminalSize: 18 })
    settings.setPreferences.mockImplementationOnce(() => { throw new Error('disk full') })
    expect(call(CHANNELS.preferencesSet, { alertFailed: false })).toEqual({ ok: false, detail: 'disk full' })
  })

  it('passes on which session is open', () => {
    call(CHANNELS.viewing, 5)
    expect(onViewing).not.toHaveBeenCalled()
    call(CHANNELS.viewing, '0000000a')
    call(CHANNELS.viewing, null)
    expect(onViewing.mock.calls).toEqual([['0000000a'], [null]])
  })

  it('asks about trust only for listed or chosen folders', () => {
    expect(call(CHANNELS.terminalTrust, 'C:\\dev\\other', size)).toMatchObject({ ok: false })
    expect(call(CHANNELS.terminalTrust, listed.cwd, null)).toMatchObject({ ok: false })
    expect(terminal.open).not.toHaveBeenCalled()
    expect(call(CHANNELS.terminalTrust, listed.cwd, size)).toEqual({ ok: true })
    expect(terminal.open).toHaveBeenCalledWith(TRUST_TERMINAL, { file: 'claude.exe', args: ['/exit'], cwd: listed.cwd }, size)
    call(CHANNELS.terminalInput, TRUST_TERMINAL, 'y')
    expect(terminal.write).toHaveBeenCalledWith(TRUST_TERMINAL, 'y')
    call(CHANNELS.terminalResize, TRUST_TERMINAL, size)
    expect(terminal.resize).toHaveBeenCalledWith(TRUST_TERMINAL, size)
    call(CHANNELS.terminalClose, TRUST_TERMINAL)
    expect(terminal.close).toHaveBeenCalledWith(TRUST_TERMINAL)
    expect(call(CHANNELS.terminalOpen, TRUST_TERMINAL, size)).toMatchObject({ ok: false })
  })

  it.each(['--help', 'my session', '0000000A', '0000000a ', '', null, ['0000000a']])('refuses %j as an id', async (id) => {
    expect(await call(CHANNELS.stop, id)).toMatchObject({ ok: false })
    expect(call(CHANNELS.terminalOpen, id, size)).toMatchObject({ ok: false })
    call(CHANNELS.terminalInput, id, 'x')
    call(CHANNELS.terminalResize, id, size)
    call(CHANNELS.terminalClose, id)
    for (const action of [backend.stopSession, terminal.open, terminal.write, terminal.resize, terminal.close]) {
      expect(action).not.toHaveBeenCalled()
    }
  })

  it.each([null, {}, { cols: 0, rows: 24 }, { cols: 80.5, rows: 24 }, { cols: 80, rows: 1e9 }])('refuses %j as a size', (bad) => {
    expect(call(CHANNELS.terminalOpen, '0000000a', bad)).toMatchObject({ ok: false })
    call(CHANNELS.terminalResize, '0000000a', bad)
    expect(terminal.open).not.toHaveBeenCalled()
    expect(terminal.resize).not.toHaveBeenCalled()
  })

  it('opens the repository of listed sessions only, and never an address from the page', async () => {
    for (const bad of ['other', listed.cwd, 'https://example.com', null]) {
      expect(await call(CHANNELS.repositoryFind, bad)).toBeNull()
      expect(await call(CHANNELS.repositoryOpen, bad)).toMatchObject({ ok: false })
    }
    expect(openPage).not.toHaveBeenCalled()
    expect(await call(CHANNELS.repositoryFind, listed.sessionId)).toBe('GitHub')
    expect(await call(CHANNELS.repositoryOpen, listed.sessionId)).toEqual({ ok: true, showsBranch: false })
    expect(findRepository).toHaveBeenCalledWith(listed.cwd, listed.branch)
    expect(openPage).toHaveBeenCalledExactlyOnceWith('https://github.com/me/app')
    openPage.mockRejectedValueOnce(new Error('no browser'))
    expect(await call(CHANNELS.repositoryOpen, listed.sessionId)).toEqual({ ok: false, detail: 'no browser' })
  })

  it('opens only listed folders, in installed IDEs', async () => {
    for (const [ide, folder] of [['vscode', 'C:\\dev\\other'], ['vscode', '--help'], ['cursor', listed.cwd], [null, listed.cwd]]) {
      expect(await call(CHANNELS.ideOpen, ide, folder)).toMatchObject({ ok: false })
    }
    expect(ides.open).not.toHaveBeenCalled()
    expect(await call(CHANNELS.ideOpen, 'vscode', listed.cwd)).toEqual({ ok: true })
    expect(ides.open).toHaveBeenCalledExactlyOnceWith('vscode', listed.cwd)
  })

  it('reads only listed subagents', async () => {
    expect(await call(CHANNELS.subagentOutput, 's', 'a1', 0)).toEqual({ ok: true, output: null })
    for (const [session, id] of [['s', '../a1'], ['s', 'a2'], ['..', 'a1'], [null, 'a1'], ['s', undefined]]) {
      expect(await call(CHANNELS.subagentOutput, session, id, 0)).toMatchObject({ ok: false })
    }
    expect(backend.readSubagentOutput).toHaveBeenCalledOnce()
    backend.readSubagentOutput.mockRejectedValueOnce(new Error('gone'))
    expect(await call(CHANNELS.subagentOutput, 's', 'a1', 0)).toEqual({ ok: false, detail: 'gone' })
  })

  it('keeps the terminal open when stopping fails', async () => {
    backend.stopSession.mockResolvedValueOnce({ ok: false, detail: 'x' } as never)
    expect(await call(CHANNELS.stop, '0000000a')).toEqual({ ok: false, detail: 'x' })
    expect(terminal.end).not.toHaveBeenCalled()
  })

  it('archives a session only if Claude says now that it is not running', async () => {
    const answers = (next: Snapshot) => backend.readSessions.mockResolvedValueOnce(next)
    for (const next of [failed, { ok: true, sessions: [] }] satisfies Snapshot[]) {
      answers(next)
      const refusal = await call(CHANNELS.archive, '0000000a')
      expect(refusal).toMatchObject({ ok: false })
      expect(refusal).not.toHaveProperty('running')
    }
    // Only this refusal says so, because the page then offers Stop again.
    answers({ ok: true, sessions: [listed] })
    expect(await call(CHANNELS.archive, '0000000a')).toMatchObject({ ok: false, running: true })
    expect(await call(CHANNELS.archive, '--help')).toMatchObject({ ok: false })
    expect(archive.set).not.toHaveBeenCalled()
    expect(refresh).not.toHaveBeenCalled()

    answers({ ok: true, sessions: [{ ...listed, live: false }] })
    expect(await call(CHANNELS.archive, '0000000a')).toEqual({ ok: true })
    expect(archive.set).toHaveBeenCalledExactlyOnceWith('s', true)
    expect(watcher.setArchived).toHaveBeenCalledExactlyOnceWith('s', true)
  })

  it('reads again after archiving only if the latest read failed', async () => {
    const ended: Snapshot = { ok: true, sessions: [{ ...listed, live: false }] }
    backend.readSessions.mockResolvedValueOnce(ended).mockResolvedValueOnce(ended)
    watcher.latest = ended
    expect(await call(CHANNELS.archive, '0000000a')).toEqual({ ok: true })
    expect(refresh).not.toHaveBeenCalled()
    watcher.latest = failed
    expect(await call(CHANNELS.archive, '0000000a')).toEqual({ ok: true })
    expect(refresh).toHaveBeenCalledOnce()
  })

  it('restores only listed sessions, and says when it could not save', () => {
    expect(call(CHANNELS.restore, '0000000a')).toMatchObject({ ok: false })
    watcher.latest = { ok: true, sessions: [listed] }
    expect(call(CHANNELS.restore, '0000000b')).toMatchObject({ ok: false })
    expect(archive.set).not.toHaveBeenCalled()
    archive.set.mockImplementationOnce(() => { throw new Error('disk full') })
    expect(call(CHANNELS.restore, '0000000a')).toEqual({ ok: false, detail: 'disk full' })
    expect(watcher.setArchived).not.toHaveBeenCalled()
    expect(call(CHANNELS.restore, '0000000a')).toEqual({ ok: true })
    expect(watcher.setArchived).toHaveBeenCalledExactlyOnceWith('s', false)
  })

  it('says that a session is resumed only if it was not running and its terminal opened', () => {
    call(CHANNELS.terminalOpen, '0000000a', size)
    // A new session may not be listed yet.
    call(CHANNELS.terminalOpen, '0000000b', size)
    watcher.sessions = [{ ...listed, live: false }]
    terminal.open.mockReturnValueOnce({ ok: false, detail: 'x' } as never)
    expect(call(CHANNELS.terminalOpen, '0000000a', size)).toEqual({ ok: false, detail: 'x' })
    backend.attachCommand.mockReturnValueOnce({ error: 'x' } as never)
    expect(call(CHANNELS.terminalOpen, '0000000a', size)).toEqual({ ok: false, detail: 'x' })
    expect(onResume).not.toHaveBeenCalled()
    expect(call(CHANNELS.terminalOpen, '0000000a', size)).toEqual({ ok: true })
    expect(onResume).toHaveBeenCalledExactlyOnceWith('0000000a')
  })

  it('opens and stops a session', async () => {
    expect(call(CHANNELS.terminalOpen, '0000000a', size)).toEqual({ ok: true })
    expect(terminal.open).toHaveBeenCalledWith('0000000a', { file: 'claude.exe', args: ['attach', '0000000a'] }, size)
    expect(await call(CHANNELS.stop, '0000000a')).toEqual({ ok: true })
    expect(terminal.end).toHaveBeenCalledWith('0000000a')
    expect(refresh).toHaveBeenCalledOnce()
  })
})

it('finds the id of a started session', () => {
  const output = 'backgrounded · a1b2c3d4 (idle — send a prompt to start)\n  claude agents             list sessions\n  claude attach a1b2c3d4    open in this terminal\n'
  expect(parseStartedId(output)).toBe('a1b2c3d4')
  expect(parseStartedId('Something else')).toBeNull()
})
