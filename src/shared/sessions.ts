/** What a session is doing. This never refers to board columns; see columns.ts. */
export type SessionState = 'working' | 'blocked' | 'done' | 'failed' | 'stopped' | 'unknown'

export interface Session {
  /** Unique per conversation. */
  sessionId: string
  /** Short id used by `claude attach`. Null for sessions started in a normal terminal. */
  id: string | null
  name: string
  cwd: string
  state: SessionState
  /** Why a blocked session is waiting, in Claude's words. */
  waitingFor: string | null
  /** When the session started, in epoch milliseconds. */
  startedAt: number | null
}

/** The latest session list, or why we could not get one. */
export type Snapshot =
  | { ok: true; sessions: Session[] }
  | { ok: false; error: 'claude-not-found' | 'claude-shim-only' | 'list-failed'; detail: string }

/** Channel names shared by the main process and the preload script. */
export const CHANNELS = { get: 'sessions:get', changed: 'sessions:changed' } as const

/** Everything the page can ask the app to do. */
export interface AgentManagerApi {
  getSnapshot(): Promise<Snapshot | null>
  onSnapshot(listener: (snapshot: Snapshot) => void): () => void
}
