import type { SessionState } from './sessions'

export interface Column {
  id: string
  title: string
  states: readonly SessionState[]
  /** Accent colour, defined in styles.css as `.tone-<name>`. */
  tone: 'running' | 'attention' | 'done' | 'neutral'
}

/** The board's columns, in order. Add, remove or reorder them here: the app adapts, but tests that name columns will need updating. */
export const COLUMNS: readonly Column[] = [
  { id: 'running', title: 'Running', states: ['working'], tone: 'running' },
  { id: 'needs-you', title: 'Needs you', states: ['blocked'], tone: 'attention' },
  { id: 'done', title: 'Done', states: ['done', 'failed', 'stopped'], tone: 'done' }
]

/** Holds sessions whose state no column claims, so they never vanish. Shown only when needed. */
export const FALLBACK: Column = { id: 'other', title: 'Other', states: [], tone: 'neutral' }

export function columnFor(state: SessionState, columns = COLUMNS): Column {
  return columns.find((c) => c.states.includes(state)) ?? FALLBACK
}

export function visibleColumns(states: Iterable<SessionState>, columns = COLUMNS): Column[] {
  const needsFallback = [...states].some((s) => columnFor(s, columns) === FALLBACK)
  return needsFallback ? [...columns, FALLBACK] : [...columns]
}
