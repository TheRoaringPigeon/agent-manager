import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Snapshot } from '../shared/sessions'

/** Claude may still write a session's last lines just after it has stopped. */
const SETTLING = 10_000

/**
 * Remembers which sessions the user archived. Claude knows nothing about this: they stay in its own
 * list, and the board leaves them out.
 */
export class Archive {
  /** When each session was archived, in epoch milliseconds. */
  private ids = new Map<string, number>()
  /** Archived before the app started, and not yet checked for having run while it was closed. */
  private unchecked = new Set<string>()
  /** False while the saved list exists but cannot be read. Saving then would erase it. */
  private loaded = false

  /** The demo has no file, so it forgets. */
  constructor(
    private readonly file: string | null,
    /** When a session last did something, in epoch milliseconds. Null if that is not known. */
    private readonly lastActive: (sessionId: string) => Promise<number | null> = async () => null
  ) {
    this.tryLoad()
  }

  /** Throws if the list cannot be read or saved, and then nothing has changed. */
  set(sessionId: string, archived: boolean): void {
    this.load()
    const ids = new Map(this.ids)
    if (archived) ids.set(sessionId, Date.now())
    else ids.delete(sessionId)
    this.save(ids)
    this.ids = ids
  }

  /**
   * Reads sessions and marks the archived ones. One that is running again, or did so while the app was closed, stops
   * being archived, so nothing runs unseen.
   */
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
    await this.checkOnce(snapshot.sessions.map((s) => s.sessionId))
    return { ok: true, sessions: snapshot.sessions.map((s) => ({ ...s, archived: this.ids.has(s.sessionId) })) }
  }

  /** Claude's list does not say that a session ran and stopped again. Only once, because later reads would see it run. */
  private async checkOnce(listed: string[]): Promise<void> {
    const ids = listed.filter((id) => this.unchecked.has(id))
    this.unchecked.clear()
    await Promise.all(ids.map(async (id) => {
      const active = await this.lastActive(id)
      const archivedAt = this.ids.get(id)
      if (active !== null && archivedAt !== undefined && active > archivedAt + SETTLING) this.forget(id)
    }))
  }

  /** Something else may have the file open for a moment, so this is tried again until it works. */
  private load(): void {
    if (this.loaded) return
    const { ids, old } = this.file ? readList(this.file) : { ids: new Map<string, number>(), old: false }
    this.ids = ids
    this.unchecked = new Set(ids.keys())
    this.loaded = true
    if (!old) return
    try {
      this.save(ids)
    } catch {
      // The next change saves it.
    }
  }

  private tryLoad(): void {
    try {
      this.load()
    } catch {
      // Tried again at the next read. Until then, archiving says why it cannot.
    }
  }

  private forget(sessionId: string): void {
    this.ids = new Map(this.ids)
    this.ids.delete(sessionId)
    try {
      this.save(this.ids)
    } catch {
      // Showing it matters more. If it is still running when the app next starts, it is forgotten then.
    }
  }

  /** Replaces the file in one step, so that a crash cannot leave half a list. */
  private save(ids: Map<string, number>): void {
    if (!this.file) return
    mkdirSync(dirname(this.file), { recursive: true })
    writeFileSync(`${this.file}.new`, JSON.stringify(Object.fromEntries(ids), null, 2))
    renameSync(`${this.file}.new`, this.file)
  }
}

/** Throws if there is a list that cannot be read. A missing one is empty. A damaged one is kept under another name. */
function readList(file: string): { ids: Map<string, number>; old: boolean } {
  let content: string
  try {
    content = readFileSync(file, 'utf8')
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') return { ids: new Map(), old: false }
    throw new Error('The list of archived sessions cannot be read right now.', { cause: error })
  }
  try {
    const saved: unknown = JSON.parse(content)
    // Older versions saved only the ids. When those were archived is unknown, so they count from now.
    if (Array.isArray(saved)) return { ids: new Map(saved.filter((id) => typeof id === 'string').map((id) => [id, Date.now()])), old: true }
    if (typeof saved === 'object' && saved !== null && Object.values(saved).every((at) => typeof at === 'number')) {
      return { ids: new Map(Object.entries(saved)), old: false }
    }
  } catch {
    // Not JSON, so damaged too.
  }
  renameSync(file, `${file}.damaged`)
  return { ids: new Map(), old: false }
}
