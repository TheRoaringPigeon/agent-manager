import type { IpcMain } from 'electron'
import { readChoice, type PaletteId } from '../shared/appearance'
import { readPreferences } from '../shared/preferences'
import { CHANNELS, TRUST_TERMINAL, type AppearanceResult, type ArchiveResult, type OutputResult, type RepositoryResult, type Result, type StartResult, type TerminalSize } from '../shared/sessions'
import type { Archive } from './archive'
import type { Backend } from './backend'
import type { Ides } from './ides'
import type { FindRepository } from './repositories'
import type { Settings } from './settings'
import type { Terminal } from './terminal'
import type { Updates } from './updates'
import type { SessionWatcher } from './watcher'

interface Parts {
  backend: Backend
  archive: Pick<Archive, 'set'>
  ides: Ides
  findRepository: FindRepository
  /** Opens a web page in the browser. */
  openPage: (url: string) => Promise<void>
  settings: Pick<Settings, 'alerts' | 'setAlerts' | 'appearance' | 'setAppearance' | 'preferences' | 'setPreferences'>
  watcher: Pick<SessionWatcher, 'latest' | 'sessions' | 'start' | 'refresh' | 'setArchived'>
  terminal: Pick<Terminal, 'open' | 'end' | 'write' | 'resize' | 'close'>
  updates: Pick<Updates, 'check' | 'checkAgain' | 'install'>
  /** Of this copy of the app. */
  version: string
  chooseFolder: () => Promise<string | null>
  /** Called with what the page shows. See setViewing. */
  onViewing: (key: string | null) => void
  /** Called when the user has chosen colours. */
  onPalette: (palette: PaletteId) => void
  /** Called with the short id once opening a terminal resumes a session that was not running. */
  onResume: (id: string) => void
}

/** Only short ids, because the CLI would also accept names and options. */
const isId = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}$/.test(value)

const isTerminal = (value: unknown): value is string => value === TRUST_TERMINAL || isId(value)

const isCount = (value: unknown) => Number.isInteger(value) && Number(value) > 0 && Number(value) <= 1000

function isSize(value: unknown): value is TerminalSize {
  return typeof value === 'object' && value !== null && 'cols' in value && 'rows' in value
    && isCount(value.cols) && isCount(value.rows)
}

const refused = (detail: string) => ({ ok: false, detail }) as const

/** Everything the page can ask for. Arguments are checked here, because the page is not trusted. */
export function addActions(ipc: Pick<IpcMain, 'handle' | 'on'>, { backend, archive, ides, findRepository, openPage, settings, watcher, terminal, updates, version, chooseFolder, onViewing, onPalette, onResume }: Parts): void {
  const chosen = new Set<string>()
  const isKnownFolder = (cwd: unknown): cwd is string => typeof cwd === 'string'
    && (chosen.has(cwd) || watcher.sessions.some((s) => s.cwd === cwd))

  ipc.handle(CHANNELS.updateCheck, () => updates.check())
  ipc.handle(CHANNELS.updateCheckAgain, () => updates.checkAgain())
  ipc.handle(CHANNELS.appVersion, () => version)
  ipc.handle(CHANNELS.updateInstall, () => updates.install())

  ipc.handle(CHANNELS.get, () => {
    // Not at launch, because an alert during the question about an update could not open its session.
    watcher.start()
    return watcher.latest
  })

  ipc.handle(CHANNELS.chooseFolder, async () => {
    const folder = await chooseFolder()
    if (folder) chosen.add(folder)
    return folder
  })

  ipc.handle(CHANNELS.start, async (_event, cwd: unknown): Promise<StartResult> => {
    if (!isKnownFolder(cwd)) return refused('Choose the folder again.')
    const result = await backend.startSession(cwd, settings.preferences.remoteControl)
    watcher.refresh()
    return result
  })

  ipc.handle(CHANNELS.stop, async (_event, id: unknown): Promise<Result> => {
    if (!isId(id)) return refused('Not a session id.')
    const result = await backend.stopSession(id)
    if (result.ok) terminal.end(id)
    watcher.refresh()
    return result
  })

  const setArchived = (sessionId: string, archived: boolean): Result => {
    try {
      archive.set(sessionId, archived)
    } catch (error) {
      return refused(error instanceof Error ? error.message : String(error))
    }
    watcher.setArchived(sessionId, archived)
    // The page hears nothing until a read works, so try one now.
    if (!watcher.latest?.ok) watcher.refresh()
    return { ok: true }
  }

  ipc.handle(CHANNELS.archive, async (_event, id: unknown): Promise<ArchiveResult> => {
    if (!isId(id)) return refused('Not a session id.')
    // Asks Claude again, because the board's list can be seconds old.
    const now = await backend.readSessions()
    if (!now.ok) return refused('Your sessions cannot be read right now.')
    const session = now.sessions.find((s) => s.id === id)
    if (!session) return refused('It is no longer listed.')
    if (session.live) return { ...refused('It is still running, so stop it first.'), running: true }
    return setArchived(session.sessionId, true)
  })

  ipc.handle(CHANNELS.restore, (_event, id: unknown): Result => {
    const session = isId(id) && watcher.sessions.find((s) => s.id === id)
    if (!session) return refused('It is no longer listed.')
    // The page would not hear about the change until a read works.
    return watcher.latest?.ok ? setArchived(session.sessionId, false) : refused('Your sessions cannot be read right now.')
  })

  ipc.handle(CHANNELS.ides, () => ides.list())

  ipc.handle(CHANNELS.ideOpen, (_event, id: unknown, cwd: unknown): Result | Promise<Result> => {
    // Only listed ones, because the id decides which program runs.
    const ide = ides.list().find((i) => i.id === id)
    if (!ide) return refused('It is not installed any more.')
    return isKnownFolder(cwd) ? ides.open(ide.id, cwd) : refused('This folder is no longer listed.')
  })

  // The page names only the session, so it cannot choose what the browser opens.
  const repositoryOf = async (sessionId: unknown) => {
    const session = watcher.sessions.find((s) => s.sessionId === sessionId)
    return session ? findRepository(session.cwd, session.branch) : null
  }

  ipc.handle(CHANNELS.repositoryFind, async (_event, sessionId: unknown) => (await repositoryOf(sessionId))?.site ?? null)

  ipc.handle(CHANNELS.repositoryOpen, async (_event, sessionId: unknown): Promise<RepositoryResult> => {
    // Looks again, because the branch may have been pushed since.
    const repository = await repositoryOf(sessionId)
    if (!repository) return refused('Its repository can no longer be found.')
    try {
      await openPage(repository.url)
      return { ok: true, showsBranch: repository.showsBranch }
    } catch (error) {
      return refused(error instanceof Error ? error.message : String(error))
    }
  })

  ipc.handle(CHANNELS.alertsGet, () => settings.alerts)

  ipc.handle(CHANNELS.alertsSet, (_event, on: unknown): Result => {
    if (typeof on !== 'boolean') return refused('Not on or off.')
    try {
      settings.setAlerts(on)
      return { ok: true }
    } catch (error) {
      return refused(error instanceof Error ? error.message : String(error))
    }
  })

  ipc.handle(CHANNELS.appearanceGet, () => settings.appearance)

  ipc.handle(CHANNELS.appearanceSet, (_event, value: unknown): AppearanceResult => {
    const choice = readChoice(value)
    if (Object.keys(choice).length === 0) return refused('Not a known choice.')
    try {
      settings.setAppearance(choice)
    } catch (error) {
      return refused(error instanceof Error ? error.message : String(error))
    }
    if (choice.palette) onPalette(choice.palette)
    return { ok: true, appearance: settings.appearance }
  })

  ipc.handle(CHANNELS.preferencesGet, () => settings.preferences)

  ipc.handle(CHANNELS.preferencesSet, (_event, value: unknown): Result => {
    const choice = readPreferences(value)
    if (Object.keys(choice).length === 0) return refused('Not a known choice.')
    try {
      settings.setPreferences(choice)
      return { ok: true }
    } catch (error) {
      return refused(error instanceof Error ? error.message : String(error))
    }
  })

  ipc.on(CHANNELS.viewing, (_event, key: unknown) => {
    if (key === null || typeof key === 'string') onViewing(key)
  })

  ipc.handle(CHANNELS.subagentOutput, async (_event, sessionId: unknown, id: unknown, size: unknown): Promise<OutputResult> => {
    // Only listed ones, because both ids become part of a file path.
    const subagent = watcher.sessions.find((s) => s.sessionId === sessionId)?.subagents.find((s) => s.id === id)
    if (!subagent || typeof sessionId !== 'string') return refused('This subagent is no longer listed.')
    try {
      return { ok: true, output: await backend.readSubagentOutput(sessionId, subagent.id, Number(size)) }
    } catch (error) {
      return refused(error instanceof Error ? error.message : String(error))
    }
  })

  ipc.handle(CHANNELS.terminalOpen, (_event, id: unknown, size: unknown): Result => {
    if (!isId(id) || !isSize(size)) return refused('Not a session id or terminal size.')
    const command = backend.attachCommand(id)
    if ('error' in command) return refused(command.error)
    const result = terminal.open(id, command, size)
    if (result.ok && watcher.sessions.some((s) => s.id === id && !s.live)) onResume(id)
    return result
  })

  ipc.handle(CHANNELS.terminalTrust, (_event, cwd: unknown, size: unknown): Result => {
    if (!isKnownFolder(cwd) || !isSize(size)) return refused('Choose the folder again.')
    const command = backend.trustCommand(cwd)
    return 'error' in command ? refused(command.error) : terminal.open(TRUST_TERMINAL, command, size)
  })

  ipc.on(CHANNELS.terminalInput, (_event, id: unknown, data: unknown) => {
    if (isTerminal(id) && typeof data === 'string') terminal.write(id, data)
  })
  ipc.on(CHANNELS.terminalResize, (_event, id: unknown, size: unknown) => {
    if (isTerminal(id) && isSize(size)) terminal.resize(id, size)
  })
  ipc.on(CHANNELS.terminalClose, (_event, id: unknown) => {
    if (isTerminal(id)) terminal.close(id)
  })
}
