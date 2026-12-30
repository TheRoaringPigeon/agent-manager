import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Session, SessionState } from '../shared/sessions'
import { viewKey } from '../shared/viewKey'

/** Not `stopped`, because that is the user's own doing. */
const RESULTS: readonly SessionState[] = ['done', 'failed']

/** Knows which finished sessions the user has not opened since. Those get the New badge. */
export class Results {
  /** Finished sessions whose result needs no badge. Null until the first list, unless a saved one was found. */
  private seen: Set<string> | null
  /** What the page shows, as for setViewing. */
  private viewing: string | null = null
  private left = { key: '', until: 0 }

  constructor(
    /** The demo has no file, so it forgets. */
    private readonly file: string | null,
    /** The list is a few seconds behind, so a result that the user watched may only be listed once they have left. */
    private readonly linger: number,
    private readonly isFocused: () => boolean
  ) {
    this.seen = file ? readSeen(file) : null
  }

  /** Call with what the page shows, whenever that changes. */
  setViewing(key: string | null): void {
    if (this.viewing !== null && this.viewing !== key && this.isFocused()) this.left = { key: this.viewing, until: Date.now() + this.linger }
    this.viewing = key
  }

  /** Marks the sessions with a new result. Call it again when the user may have seen one. */
  mark(sessions: readonly Session[]): Session[] {
    // The first time ever, everything finished counts as seen. Otherwise the whole board would be new.
    const first = this.seen === null
    const seen = new Set(this.seen)
    const marked = sessions.map((session) => {
      // One in another terminal cannot be opened here, so its badge would never mean anything.
      const finished = session.id !== null && RESULTS.includes(session.state)
      if (!finished) seen.delete(session.sessionId)
      else if (first || this.isWatched(session)) seen.add(session.sessionId)
      return { ...session, isNew: finished && !seen.has(session.sessionId) }
    })
    const changed = first || seen.size !== this.seen!.size || [...seen].some((id) => !this.seen!.has(id))
    this.seen = seen
    if (changed) this.save(seen)
    return marked
  }

  private isWatched(session: Session): boolean {
    const key = viewKey(session)
    return (key === this.viewing && this.isFocused()) || (key === this.left.key && Date.now() < this.left.until)
  }

  /** Replaces the file in one step, so that a crash cannot leave half a list. */
  private save(seen: Set<string>): void {
    if (!this.file) return
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      writeFileSync(`${this.file}.new`, JSON.stringify([...seen], null, 2))
      renameSync(`${this.file}.new`, this.file)
    } catch {
      // Only badges are at stake. The next change saves the whole list again.
    }
  }
}

/** Null if there is no list, or a damaged one. */
function readSeen(file: string): Set<string> | null {
  try {
    const ids: unknown = JSON.parse(readFileSync(file, 'utf8'))
    return Array.isArray(ids) ? new Set(ids.filter((id) => typeof id === 'string')) : null
  } catch {
    return null
  }
}
