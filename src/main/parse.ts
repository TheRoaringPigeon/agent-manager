import type { Session, SessionState } from '../shared/sessions'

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

/**
 * A finished session that is then stopped still says `done`, but loses its status. One that is
 * just starting has no status yet either, so a missing status counts only once work has ended.
 */
const isLive = (raw: Record<string, unknown>) => text(raw.status) !== null || !ENDED.includes(stateOf(raw))

/** Reads the output of `claude agents --json --all`, which leaves out subagents. Throws if it is not a JSON list. */
export function parseSessions(output: string): Session[] {
  const list: unknown = JSON.parse(output)
  if (!Array.isArray(list)) throw new Error('Expected a list of sessions')
  return list.flatMap((item: unknown): Session[] => {
    if (typeof item !== 'object' || item === null) return []
    const raw = item as Record<string, unknown>
    const sessionId = text(raw.sessionId)
    const cwd = text(raw.cwd)
    if (!sessionId || !cwd) return []
    return [{
      sessionId,
      cwd,
      id: text(raw.id),
      name: text(raw.name) ?? UNTITLED,
      state: stateOf(raw),
      live: isLive(raw),
      archived: false,
      waitingFor: text(raw.waitingFor),
      startedAt: typeof raw.startedAt === 'number' ? raw.startedAt : null,
      subagents: []
    }]
  })
}
