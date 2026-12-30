import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, join } from 'node:path'
import { promisify } from 'node:util'
import type { Snapshot } from '../shared/sessions'
import { parseSessions } from './parse'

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

export async function readSessions(): Promise<Snapshot> {
  const claude = findClaude()
  if ('error' in claude) return { ok: false, ...claude }
  try {
    const { stdout } = await run(claude.path, ['agents', '--json', '--all'], {
      cwd: homedir(),
      timeout: TIMEOUT,
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true
    })
    return { ok: true, sessions: parseSessions(stdout) }
  } catch (error) {
    return { ok: false, error: 'list-failed', detail: failureDetail(error) }
  }
}
