import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Snapshot } from '../shared/sessions'

/**
 * Remembers which sessions the user archived. Claude knows nothing about this: they stay in its own
 * list, and the board leaves them out.
 */
export class Archive {
  private ids = new Set<string>()
  /** False while the saved list exists but cannot be read. Saving then would erase it. */
  private loaded = false

  /** The demo has no file, so it forgets. */
  constructor(private readonly file: string | null) {
    this.tryLoad()
  }

  /** Throws if the list cannot be read or saved, and then nothing has changed. */
  set(sessionId: string, archived: boolean): void {
    this.load()
    const ids = new Set(this.ids)
    if (archived) ids.add(sessionId)
    else ids.delete(sessionId)
    this.save(ids)
    this.ids = ids
  }

  /** Reads sessions and marks the archived ones. One that is running again stops being archived, so nothing runs unseen. */
  async read(readSessions: () => Promise<Snapshot>): Promise<Snapshot> {
    // Until this works, archived sessions show on the board.
    this.tryLoad()
    // One archived during the read was checked more recently than what the read says.
    const before = this.ids
    const snapshot = await readSessions()
    if (!snapshot.ok) return snapshot
    for (const { live, sessionId } of snapshot.sessions) {
      if (live && before.has(sessionId) && this.ids.has(sessionId)) this.forget(sessionId)
    }
    return { ok: true, sessions: snapshot.sessions.map((s) => ({ ...s, archived: this.ids.has(s.sessionId) })) }
  }

  /** Something else may have the file open for a moment, so this is tried again until it works. */
  private load(): void {
    if (this.loaded) return
    this.ids = new Set(this.file ? readList(this.file) : [])
    this.loaded = true
  }

  private tryLoad(): void {
    try {
      this.load()
    } catch {
      // Tried again at the next read. Until then, archiving says why it cannot.
    }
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

/** Throws if there is a list that cannot be read. A missing one is empty. A damaged one is kept under another name. */
function readList(file: string): string[] {
  let content: string
  try {
    content = readFileSync(file, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return []
    throw new Error('The list of archived sessions cannot be read right now.', { cause: error })
  }
  try {
    const ids: unknown = JSON.parse(content)
    if (Array.isArray(ids)) return ids.filter((id) => typeof id === 'string')
  } catch {
    // Not JSON, so damaged too.
  }
  renameSync(file, `${file}.damaged`)
  return []
}
