import type { Session, SessionState } from '../shared/sessions'

export interface ListedSession extends Session {
  /** False while Claude lists it as busy, or as something new. Also true for one that has no process. */
  idle: boolean
}

const STATES = new Map<string, SessionState>(
  (['working', 'blocked', 'done', 'failed', 'stopped'] as const).map((state) => [state, state])
)

/** Sessions in a normal terminal report only a status, not a state. */
const STATUSES = new Map<string, SessionState>([
  ['busy', 'working'],
  ['waiting', 'blocked'],
  ['idle', 'done']
])

/** Shown for a session that Claude has not named. */
export const UNTITLED = 'Untitled session'

const text = (value: unknown) => (typeof value === 'string' && value ? value : null)

function stateOf(raw: Record<string, unknown>): SessionState {
  const state = text(raw.state)
  if (state) return STATES.get(state) ?? 'unknown'
  return STATUSES.get(text(raw.status) ?? '') ?? 'unknown'
}

/** Finds the new session's id in what `claude --bg` prints. */
export function parseStartedId(output: string): string | null {
  return /\bclaude attach ([0-9a-f]{8})\b/.exec(output)?.[1] ?? null
}

const ENDED: readonly SessionState[] = ['done', 'failed', 'stopped']

/** Far longer than a session takes to report a status, which was about 2 seconds when tried. */
const STARTING = 60_000

const startOf = (raw: Record<string, unknown>) => (typeof raw.startedAt === 'number' ? raw.startedAt : null)
const isYoung = (raw: Record<string, unknown>, now: number) => now - (startOf(raw) ?? 0) < STARTING

/**
 * A normal terminal is listed for about half a second before it says anything about itself. The age limit is for a
 * renamed status, which would otherwise hide all of them for good.
 */
const isAppearing = (raw: Record<string, unknown>, now: number) =>
  !text(raw.id) && !text(raw.state) && !text(raw.status) && isYoung(raw, now)

/**
 * Only a session with a process has a status. One that is just starting has none yet, and looks the same as one that
 * was waiting when its process ended, such as after a restart or an hour unused. Only its age tells them apart.
 */
const isLive = (raw: Record<string, unknown>, now: number) =>
  text(raw.status) !== null || (!ENDED.includes(stateOf(raw)) && isYoung(raw, now))

const URGENT_FIRST: readonly SessionState[] = ['blocked', 'working', 'done']

/** Lower is better. A background session that runs can be opened here. One that does not says nothing about its terminals. */
function rank({ id, live, state }: Session): number {
  if (id !== null) return live ? -1 : URGENT_FIRST.length + 1
  const place = URGENT_FIRST.indexOf(state)
  return place === -1 ? URGENT_FIRST.length : place
}

/**
 * Claude lists a finished background session once more for each normal terminal that resumed it, all with one session
 * id. Everything after this expects a conversation only once.
 */
function onePerConversation(sessions: ListedSession[]): ListedSession[] {
  const best = new Map<string, ListedSession>()
  for (const session of sessions) {
    const other = best.get(session.sessionId)
    if (!other || rank(session) < rank(other)) best.set(session.sessionId, session)
  }
  return [...best.values()]
}

/**
 * Reads the output of `claude agents --json --all`, which leaves out subagents, branches, models and whether there is
 * a conversation. Gives each conversation once. Throws if it is not a JSON list.
 */
export function parseSessions(output: string, now = Date.now()): ListedSession[] {
  const list: unknown = JSON.parse(output)
  if (!Array.isArray(list)) throw new Error('Expected a list of sessions')
  return onePerConversation(list.flatMap((item: unknown): ListedSession[] => {
    if (typeof item !== 'object' || item === null) return []
    const raw = item as Record<string, unknown>
    const sessionId = text(raw.sessionId)
    const cwd = text(raw.cwd)
    if (!sessionId || !cwd || isAppearing(raw, now)) return []
    return [{
      sessionId,
      cwd,
      id: text(raw.id),
      name: text(raw.name) ?? UNTITLED,
      state: stateOf(raw),
      idle: (text(raw.status) ?? 'idle') === 'idle',
      live: isLive(raw, now),
      archived: false,
      isNew: false,
      waitingFor: text(raw.waitingFor),
      startedAt: startOf(raw),
      branch: null,
      model: null,
      hasConversation: true,
      subagents: []
    }]
  }))
}
