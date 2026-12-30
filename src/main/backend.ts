import type { Result, Snapshot, StartResult } from '../shared/sessions'
import type { SubagentOutput } from '../shared/subagents'

export interface Command {
  file: string
  args: string[]
}

/** Where sessions come from and how to control them: the Claude CLI, or the demo. */
export interface Backend {
  readSessions(): Promise<Snapshot>
  /** The program that shows a session's terminal. */
  attachCommand(id: string): Command | { error: string }
  startSession(cwd: string): Promise<StartResult>
  stopSession(id: string): Promise<Result>
  /** Null if the subagent's transcript still has the size given. */
  readSubagentOutput(sessionId: string, subagentId: string, size: number): Promise<SubagentOutput | null>
}
