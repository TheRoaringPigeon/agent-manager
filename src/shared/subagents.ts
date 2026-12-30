export interface Subagent {
  id: string
  /** The subagent that started this one. Null if the session did. */
  parentId: string | null
  /** The kind of agent, such as "Explore". */
  type: string
  description: string
  /** `stopped` means it was interrupted before it finished. */
  state: 'working' | 'finished' | 'stopped'
}

/** One step of a subagent's work. */
export type SubagentEntry =
  | { kind: 'task' | 'text' | 'report'; text: string }
  | { kind: 'tool'; name: string; summary: string; result: string | null; failed: boolean }

export interface SubagentOutput {
  /** Size of the transcript read, to ask later whether it has grown. */
  size: number
  entries: SubagentEntry[]
}

/** Puts each subagent under the one that started it, keeping the given order otherwise. */
export function nested(subagents: readonly Subagent[]): { subagent: Subagent; depth: number }[] {
  const known = new Set(subagents.map((s) => s.id))
  const under = (parentId: string | null, depth: number): { subagent: Subagent; depth: number }[] =>
    subagents
      .filter((s) => (s.parentId !== null && known.has(s.parentId) ? s.parentId : null) === parentId)
      .flatMap((subagent) => [{ subagent, depth }, ...under(subagent.id, depth + 1)])
  return under(null, 0)
}
