import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { promisify } from 'node:util'
import type { Backend, Command } from './backend'
import type { Result, Session, SessionState, Snapshot, StartResult } from '../shared/sessions'
import { parseSessions, parseStartedId, UNTITLED, type ListedSession } from './parse'
import { lastActive, lastReply, readDetails, readSubagentOutput, readSubagents, readTitle, wasInterrupted } from './subagents'

const run = promisify(execFile)
const TIMEOUT = 15_000

export type ClaudeLocation = { path: string } | { error: 'claude-not-found' | 'claude-shim-only'; detail: string }

/**
 * Finds claude.exe. A `.cmd` shim is reported rather than used, because running one needs a
 * shell, and a shell could end up receiving text meant for Claude.
 */
export function findClaude(pathVar = process.env.PATH ?? '', home = homedir()): ClaudeLocation {
  const folders = pathVar.split(delimiter).map((f) => f.trim().replace(/^"|"$/g, '')).filter(Boolean)
  // The native installer's folder, in case PATH is stale.
  folders.push(join(home, '.local', 'bin'))
  const exe = folders.map((f) => join(f, 'claude.exe')).find((f) => existsSync(f))
  if (exe) return { path: exe }
  const shim = folders.map((f) => join(f, 'claude.cmd')).find((f) => existsSync(f))
  return shim ? { error: 'claude-shim-only', detail: shim } : { error: 'claude-not-found', detail: '' }
}

/** Node's own message for a timeout does not say it was one. It only sets `killed`. */
export function failureDetail(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  if ('killed' in error && error.killed) return `Claude did not answer within ${TIMEOUT / 1000} seconds.`
  return error.message
}

async function runClaude(path: string, args: string[], cwd = homedir()): Promise<string> {
  const running = run(path, args, { cwd, timeout: TIMEOUT, maxBuffer: 16 * 1024 * 1024, windowsHide: true })
  running.child.stdin?.end()
  return (await running).stdout
}

/** Claude may also name a new session after its id. */
const nameOf = async (s: Session) => (s.name === UNTITLED || s.name === s.id ? await readTitle(s.sessionId) ?? s.name : s.name)

/** Claude goes on listing an interrupted session as working, just like one that waits for a wakeup it scheduled. */
const stateOf = async ({ state, idle, sessionId }: ListedSession): Promise<SessionState> =>
  (state === 'working' && idle && await wasInterrupted(sessionId) ? 'stopped' : state)

async function readSessions(): Promise<Snapshot> {
  const claude = findClaude()
  if ('error' in claude) return { ok: false, ...claude }
  try {
    const sessions = parseSessions(await runClaude(claude.path, ['agents', '--json', '--all']))
    return { ok: true, sessions: await Promise.all(sessions.map(async (listed) => {
      const { idle, ...s } = listed
      return {
        ...s, ...await readDetails(s.sessionId), state: await stateOf(listed), name: await nameOf(s),
        hasConversation: await lastActive(s.sessionId) !== null, subagents: await readSubagents(s)
      }
    })) }
  } catch (error) {
    return { ok: false, error: 'list-failed', detail: failureDetail(error) }
  }
}

const NOT_FOUND = 'claude.exe was not found.'

function attachCommand(id: string): Command | { error: string } {
  const claude = findClaude()
  return 'error' in claude ? { error: NOT_FOUND } : { file: claude.path, args: ['attach', id] }
}

/** Claude asks about trust before it does anything else. The /exit then ends it, so it never becomes a session. */
function trustCommand(cwd: string): Command | { error: string } {
  const claude = findClaude()
  return 'error' in claude ? { error: NOT_FOUND } : { file: claude.path, args: ['/exit'], cwd }
}

/** Not the home folder's refusal, which starts the same. Trust there is never recorded, so its prompt cannot help. */
const NEEDS_TRUST = /^Workspace not trusted\. Run `claude` in .+ accept the trust prompt/m

async function startSession(cwd: string, remoteControl: boolean): Promise<StartResult> {
  const claude = findClaude()
  if ('error' in claude) return { ok: false, detail: NOT_FOUND }
  try {
    const output = await runClaude(claude.path, ['--bg', ...(remoteControl ? ['--remote-control'] : [])], cwd)
    const id = parseStartedId(output)
    return id ? { ok: true, id } : { ok: false, detail: output.trim() || 'Claude did not say which session it started.' }
  } catch (error) {
    const detail = cliMessage(error)
    return { ok: false, detail, untrusted: NEEDS_TRUST.test(detail) }
  }
}

async function stopSession(id: string): Promise<Result> {
  const claude = findClaude()
  if ('error' in claude) return { ok: false, detail: NOT_FOUND }
  try {
    await runClaude(claude.path, ['stop', id])
    return { ok: true }
  } catch (error) {
    return { ok: false, detail: cliMessage(error) }
  }
}

/** Claude explains itself on stderr, such as when a folder is not trusted yet. */
function cliMessage(error: unknown): string {
  const stderr = error instanceof Error && 'stderr' in error ? String(error.stderr).trim() : ''
  return stderr || failureDetail(error)
}

export const claudeBackend: Backend = { readSessions, attachCommand, trustCommand, startSession, stopSession, lastActive, lastReply, readSubagentOutput }
