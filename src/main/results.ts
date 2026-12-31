import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Session, SessionState } from '../shared/sessions'
import { viewKey } from '../shared/viewKey'

/** Not `stopped`, because that is the user's own doing. */
const RESULTS: readonly SessionState[] = ['done', 'failed']

/** Knows which finished sessions the user has not opened since. Those get the New badge. */
export class Results {
  /**
   * Finished sessions whose result needs no badge, with the reply that was seen, or null if that is not known.
   * The whole map is null until the first list, unless a saved one was found.
   */
  private seen: Map<string, string | null> | null
  /** The last reply of each finished session, as last loaded. */
  private replies = new Map<string, string | null>()
  /** What the page shows, as for setViewing. */
  private viewing: string | null = null
  private left = { key: '', until: 0 }
  /** The conversations that were open in another terminal when last marked. */
  private elsewhere = new Set<string>()

  constructor(
    /** The demo has no file, so it forgets. */
    private readonly file: string | null,
    /** The list is a few seconds behind, so a result that the user watched may only be listed once they have left. */
    private readonly linger: number,
    private readonly isFocused: () => boolean,
    /** An id that changes only when Claude says something new in the session. Null if it is not known. */
    private readonly lastReply: (sessionId: string) => Promise<string | null> = async () => null
  ) {
    this.seen = file ? readSeen(file) : null
  }

  /** Call with what the page shows, whenever that changes. */
  setViewing(key: string | null): void {
    if (this.viewing !== null && this.viewing !== key && this.isFocused()) this.left = { key: this.viewing, until: Date.now() + this.linger }
    this.viewing = key
  }

  /** Call with each list that was just read, before marking it. Separate, so that marking never has to wait. */
  async loadReplies(sessions: readonly Session[]): Promise<void> {
    const needed = sessions.filter((session) => isFinished(session) || isElsewhere(session))
    this.replies = new Map(await Promise.all(needed.map(async ({ sessionId }) => [sessionId, await this.lastReply(sessionId)] as const)))
  }

  /** Marks the sessions with a new result, going by the replies loaded last. Call it again when the user may have seen one. */
  mark(sessions: readonly Session[]): Session[] {
    // The first time ever, everything finished counts as seen. Otherwise the whole board would be new.
    const first = this.seen === null
    const seen = new Map(this.seen)
    const marked = sessions.map((session) => {
      const { sessionId } = session
      const finished = isFinished(session)
      const reply = this.replies.get(sessionId) ?? null
      const seenReply = seen.get(sessionId) ?? null
      // What is said in another terminal is read there. Its last reply may only be found once that terminal has closed.
      if (isElsewhere(session) || (finished && this.elsewhere.has(sessionId))) seen.set(sessionId, reply ?? seenReply)
      else if (!finished) seen.delete(sessionId)
      else if (first || this.isWatched(session)) seen.set(sessionId, reply ?? seenReply)
      else if (seen.has(sessionId) && reply !== null && reply !== seenReply) {
        // Claude can list a failure just before it saves the reply, so one that was not known does not count as new.
        if (seenReply === null) seen.set(sessionId, reply)
        // It worked again without the app noticing.
        else seen.delete(sessionId)
      }
      return { ...session, isNew: finished && !seen.has(sessionId) }
    })
    const changed = first || seen.size !== this.seen!.size || [...seen].some(([id, reply]) => this.seen!.get(id) !== reply)
    this.seen = seen
    this.elsewhere = new Set(sessions.filter(isElsewhere).map((s) => s.sessionId))
    if (changed) this.save(seen)
    return marked
  }

  private isWatched(session: Session): boolean {
    const key = viewKey(session)
    return (key === this.viewing && this.isFocused()) || (key === this.left.key && Date.now() < this.left.until)
  }

  /** Replaces the file in one step, so that a crash cannot leave half a list. */
  private save(seen: Map<string, string | null>): void {
    if (!this.file) return
    try {
      mkdirSync(dirname(this.file), { recursive: true })
      writeFileSync(`${this.file}.new`, JSON.stringify(Object.fromEntries(seen), null, 2))
      renameSync(`${this.file}.new`, this.file)
    } catch {
      // Only badges are at stake. The next change saves the whole list again.
    }
  }
}

const isElsewhere = (session: Session) => session.id === null

/** One in another terminal cannot be opened here, so its badge would never mean anything. */
const isFinished = (session: Session) => !isElsewhere(session) && RESULTS.includes(session.state)

/** Null if there is no list, or a damaged one. */
function readSeen(file: string): Map<string, string | null> | null {
  try {
    const saved: unknown = JSON.parse(readFileSync(file, 'utf8'))
    // Older versions saved only the sessions' ids. What each says now then counts as seen.
    if (Array.isArray(saved)) return new Map(saved.filter((id) => typeof id === 'string').map((id) => [id, null]))
    if (typeof saved !== 'object' || saved === null) return null
    const seen = Object.entries(saved)
    return seen.every(([, reply]) => reply === null || typeof reply === 'string') ? new Map(seen) : null
  } catch {
    return null
  }
}
