import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Snapshot } from '../shared/sessions'

/**
 * Remembers which sessions the user archived. Claude knows nothing about this: they stay in its own
 * list, and the board leaves them out.
 */
export class Archive {
  private ids: Set<string>

  /** The demo has no file, so it forgets. */
  constructor(private readonly file: string | null) {
    this.ids = new Set(file ? load(file) : [])
  }

  /** Throws if the list cannot be saved, and then nothing has changed. */
  set(sessionId: string, archived: boolean): void {
    const ids = new Set(this.ids)
    if (archived) ids.add(sessionId)
    else ids.delete(sessionId)
    this.save(ids)
    this.ids = ids
  }

  /** Reads sessions and marks the archived ones. One that is running again stops being archived, so nothing runs unseen. */
  async read(readSessions: () => Promise<Snapshot>): Promise<Snapshot> {
    // One archived during the read was checked more recently than what the read says.
    const before = this.ids
    const snapshot = await readSessions()
    if (!snapshot.ok) return snapshot
    for (const { live, sessionId } of snapshot.sessions) {
      if (live && before.has(sessionId) && this.ids.has(sessionId)) this.forget(sessionId)
    }
    return { ok: true, sessions: snapshot.sessions.map((s) => ({ ...s, archived: this.ids.has(s.sessionId) })) }
  }

  private forget(sessionId: string): void {
    this.ids = new Set(this.ids)
    this.ids.delete(sessionId)
    try {
      this.save(this.ids)
    } catch {
      // Showing it matters more. If it is still running when the app next starts, it is forgotten then.
    }
  }

  /** Replaces the file in one step, so that a crash cannot leave half a list. */
  private save(ids: Set<string>): void {
    if (!this.file) return
    mkdirSync(dirname(this.file), { recursive: true })
    writeFileSync(`${this.file}.new`, JSON.stringify([...ids], null, 2))
    renameSync(`${this.file}.new`, this.file)
  }
}

/** A missing or damaged list counts as empty, which only puts sessions back on the board. */
function load(file: string): string[] {
  try {
    const ids: unknown = JSON.parse(readFileSync(file, 'utf8'))
    return Array.isArray(ids) ? ids.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
}
