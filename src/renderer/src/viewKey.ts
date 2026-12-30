import type { Session } from '../../shared/sessions'

const WATCH = 'watch:'

/** Names an open session: its short id, or its session id if it belongs to another terminal and has none. */
export const viewKey = (session: Session) => session.id ?? WATCH + session.sessionId

/** The short id to open a terminal with. Null for sessions that can only be watched. */
export const terminalId = (key: string) => (key.startsWith(WATCH) ? null : key)
