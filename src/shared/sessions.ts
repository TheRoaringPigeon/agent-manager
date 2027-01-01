import type { Appearance } from './appearance'
import type { Preferences } from './preferences'
import type { Subagent, SubagentOutput } from './subagents'

/** What a session is doing. This never refers to board columns; see columns.ts. */
export type SessionState = 'working' | 'blocked' | 'done' | 'failed' | 'stopped' | 'unknown'

export interface Session {
  /** Unique per conversation, and in the list. */
  sessionId: string
  /** Short id used by `claude attach`. Null while the conversation is open in a normal terminal. */
  id: string | null
  name: string
  cwd: string
  state: SessionState
  /** False once its process has ended, whatever its state. It can then be resumed. */
  live: boolean
  /** True if the user took it off the board. Only this app knows, not Claude. */
  archived: boolean
  /** True if it finished or failed and the user has not opened it since. Only this app knows, not Claude. */
  isNew: boolean
  /** Why a blocked session is waiting, in Claude's words. */
  waitingFor: string | null
  /** When the session started, in epoch milliseconds. */
  startedAt: number | null
  /** The Git branch it last worked on. Null if there is none or it is not known. */
  branch: string | null
  /** The id of the model that last replied, such as `claude-opus-5-6`. Null if not known. */
  model: string | null
  /**
   * False if Claude has no transcript of it: it never got a message, or Claude deleted the conversation, by default after
   * 30 days. Resuming it then can send the prompt it was started with again.
   */
  hasConversation: boolean
  /** Oldest first. */
  subagents: Subagent[]
}

/** The latest session list, or why we could not get one. */
export type Snapshot =
  | { ok: true; sessions: Session[] }
  | { ok: false; error: 'claude-not-found' | 'claude-shim-only' | 'list-failed'; detail: string }

export type Result = { ok: true } | { ok: false; detail: string }
export type OutputResult = { ok: true; output: SubagentOutput | null } | { ok: false; detail: string }
export type StartResult =
  | { ok: true; id: string }
  /** `untrusted` if Claude wants the user to trust the folder first. */
  | { ok: false; detail: string; untrusted?: boolean }

export type AppearanceResult = { ok: true; appearance: Appearance } | { ok: false; detail: string }

/** The version of a newer release, or null if there is none. */
export type UpdateCheck = { ok: true; version: string | null } | { ok: false; detail: string }

export type ArchiveResult =
  | { ok: true }
  /** `running` if that is why it was refused. */
  | { ok: false; detail: string; running?: boolean }

/** `showsBranch` is false if it is the repository's front page. */
export type RepositoryResult = { ok: true; showsBranch: boolean } | { ok: false; detail: string }

export interface Ide {
  id: string
  name: string
}

export interface TerminalSize {
  cols: number
  rows: number
}

/** Names the terminal that shows Claude's trust prompt, in place of a session's short id. */
export const TRUST_TERMINAL = 'trust'

/** What the page tells setViewing from the start of an install until the board is back. No session can be opened then. */
export const UPDATE_VIEW = 'updating'

/** Channel names shared by the main process and the preload script. */
export const CHANNELS = {
  get: 'sessions:get',
  changed: 'sessions:changed',
  start: 'sessions:start',
  stop: 'sessions:stop',
  archive: 'sessions:archive',
  restore: 'sessions:restore',
  chooseFolder: 'folders:choose',
  ides: 'ides:list',
  ideOpen: 'ides:open',
  repositoryFind: 'repository:find',
  repositoryOpen: 'repository:open',
  subagentOutput: 'subagents:output',
  alertsGet: 'alerts:get',
  alertsSet: 'alerts:set',
  appearanceGet: 'appearance:get',
  appearanceSet: 'appearance:set',
  preferencesGet: 'preferences:get',
  preferencesSet: 'preferences:set',
  viewing: 'view:changed',
  viewOpen: 'view:open',
  terminalOpen: 'terminal:open',
  terminalTrust: 'terminal:trust',
  terminalInput: 'terminal:input',
  terminalResize: 'terminal:resize',
  terminalClose: 'terminal:close',
  terminalData: 'terminal:data',
  terminalExit: 'terminal:exit',
  updateCheck: 'update:check',
  updateCheckAgain: 'update:check-again',
  appVersion: 'app:version',
  updateInstall: 'update:install',
  updateProgress: 'update:progress'
} as const

/** Everything the page can ask the app to do. */
export interface AgentManagerApi {
  /** The Windows build number, which decides how its terminals behave. */
  windowsBuild: number
  /** The version of a newer release. Null if there is none, or if that cannot be found out quickly. */
  checkForUpdate(): Promise<string | null>
  /** Looks again, and says what went wrong if that fails. */
  checkForUpdateAgain(): Promise<UpdateCheck>
  /** The version of this copy of the app. */
  getVersion(): Promise<string>
  /** Downloads and installs it, which closes the app. Answers only if that failed, or just before the app closes. */
  installUpdate(): Promise<Result>
  /** Called with percentages while it downloads. */
  onUpdateProgress(listener: (percent: number) => void): () => void
  /** Asking for the first time starts the reading of sessions. */
  getSnapshot(): Promise<Snapshot | null>
  onSnapshot(listener: (snapshot: Snapshot) => void): () => void
  /** Starts an idle background session. The folder must be one on the board or from chooseFolder. */
  startSession(cwd: string): Promise<StartResult>
  /** Ends the session but keeps its conversation. Opening its terminal resumes it. */
  stopSession(id: string): Promise<Result>
  /** Takes a session off the board. Refused while it is running. */
  archiveSession(id: string): Promise<ArchiveResult>
  /** Puts an archived session back on the board, without starting it. */
  restoreSession(id: string): Promise<Result>
  /** Asks the user for a folder. Null if they cancel. */
  chooseFolder(): Promise<string | null>
  /** The IDEs that are installed, best first. */
  listIdes(): Promise<Ide[]>
  /** Opens a folder in an IDE. The folder must be one on the board or from chooseFolder. */
  openInIde(ideId: string, cwd: string): Promise<Result>
  /** The name of the site that hosts a session's repository, such as GitHub. Null if there is none on a known site. */
  findRepository(sessionId: string): Promise<string | null>
  /** Opens the session's branch on that site in the browser, or the front page if the branch is not there. */
  openRepository(sessionId: string): Promise<RepositoryResult>
  /** Reads what a subagent has done. The output is null if its transcript still has the size given. */
  readSubagent(sessionId: string, subagentId: string, size: number): Promise<OutputResult>
  /** Whether the user wants a notification when a session needs them. */
  getAlerts(): Promise<boolean>
  setAlerts(on: boolean): Promise<Result>
  /** How the app looks today. Ask again now and then, because a new day can bring another animation. */
  getAppearance(): Promise<Appearance>
  /** Changes only what is given, and answers with all of it. */
  setAppearance(choice: Partial<Appearance>): Promise<AppearanceResult>
  /** The other settings. */
  getPreferences(): Promise<Preferences>
  /** Changes only what is given. */
  setPreferences(choice: Partial<Preferences>): Promise<Result>
  /** Tells the app what the user can see, so that it does not alert about that: a view key, null for the board, or any other text. */
  setViewing(key: string | null): void
  /** Called with a view key when the user clicks a notification. */
  onOpenView(listener: (key: string) => void): () => void
  /** Opens a session's terminal, closing any other. Resumes the session if it was not running. */
  openTerminal(id: string, size: TerminalSize): Promise<Result>
  /** Opens Claude's own trust prompt for a folder as TRUST_TERMINAL, closing any other. It exits once answered. */
  openTrustPrompt(cwd: string, size: TerminalSize): Promise<Result>
  sendInput(id: string, data: string): void
  resizeTerminal(id: string, size: TerminalSize): void
  /** Closes the terminal only. The session keeps running. */
  closeTerminal(id: string): void
  onTerminalData(listener: (id: string, data: string) => void): () => void
  onTerminalExit(listener: (id: string) => void): () => void
}
