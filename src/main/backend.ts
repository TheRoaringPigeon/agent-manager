import type { Result, Snapshot, StartResult } from '../shared/sessions'
import type { SubagentOutput } from '../shared/subagents'

export interface Command {
  file: string
  args: string[]
  /** The home folder if missing. */
  cwd?: string
}

/** Where sessions come from and how to control them: the Claude CLI, or the demo. */
export interface Backend {
  readSessions(): Promise<Snapshot>
  /** The program that shows a session's terminal. */
  attachCommand(id: string): Command | { error: string }
  /** The program that asks the user whether to trust a folder, and exits once they answer. */
  trustCommand(cwd: string): Command | { error: string }
  /** With `remoteControl` it can be continued from the user's other devices, also after it was stopped and resumed. */
  startSession(cwd: string, remoteControl: boolean): Promise<StartResult>
  stopSession(id: string): Promise<Result>
  /** When a session last did something, in epoch milliseconds. Null if that is not known. */
  lastActive(sessionId: string): Promise<number | null>
  /** An id that changes only when Claude says something new in the session. Null if it is not known. */
  lastReply(sessionId: string): Promise<string | null>
  /** Null if the subagent's transcript still has the size given. */
  readSubagentOutput(sessionId: string, subagentId: string, size: number): Promise<SubagentOutput | null>
}
