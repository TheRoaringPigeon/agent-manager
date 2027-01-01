import type { Preferences } from '../shared/preferences'
import type { Session } from '../shared/sessions'
import { viewKey } from '../shared/viewKey'

/** Whether the user wants alerts about sessions in this state. */
export function wantsAlert({ alertBlocked, alertFailed, alertFinished }: Preferences, state: Session['state']): boolean {
  return state === 'done' ? alertFinished : state === 'failed' ? alertFailed : alertBlocked
}

/** Decides which sessions have started to need the user or have a new result, by comparing each list with what was seen before. */
export class Alerts {
  private started = false
  // Both maps use view keys, because a conversation's waits in a normal terminal and in the background are separate.
  private readonly states = new Map<string, Session['state']>()
  /** Those listed last time as finished with a result the user had not seen. */
  private unseen = new Set<string>()
  /** Waits that need no more alerts, with their reason. Null if the reason was not known, which covers any. */
  private readonly handled = new Map<string, string | null>()

  /** The sessions to alert about. The first list only shows how things were before the app started. */
  next(sessions: readonly Session[]): Session[] {
    const news = sessions.filter((session) => this.isNews(session))
    const first = !this.started
    this.started = true
    this.unseen = new Set(sessions.filter(isUnseen).map(viewKey))
    return first ? [] : news.filter((session) => !session.archived)
  }

  /**
   * Call when the user resumes a session here. Its old wait is over then, so the next question is a new one. Not for a
   * session that is still running, because that would repeat the alert about a wait the user has just looked at.
   */
  resumed(key: string): void {
    this.handled.delete(key)
  }

  private isNews(session: Session): boolean {
    const { state, live, waitingFor } = session
    const key = viewKey(session)
    const before = this.states.get(key)
    this.states.set(key, state)
    if (state !== 'blocked') {
      this.handled.delete(key)
      // Goes by the New badge, because stopping or resuming a session also makes Claude list it as done again.
      if (isUnseen(session)) return before !== undefined && !this.unseen.has(key)
      return state === 'failed' && before !== undefined && before !== 'failed'
    }
    const handled = this.handled.get(key)
    if (!live) {
      // Claude may start it again by itself. If it waited before we first saw it, that is the same old wait.
      if (before === undefined) this.handled.set(key, null)
      return false
    }
    // A background session without a reason has no prompt yet, unless it was working, as when its login expires.
    // Those in a normal terminal may never give one.
    if (waitingFor === null && session.id !== null && before !== 'working') return false
    this.handled.set(key, waitingFor)
    return handled === undefined || (handled !== null && handled !== waitingFor)
  }
}

const isUnseen = ({ state, isNew }: Session) => state === 'done' && isNew

/** The notifications still listed by Windows: at most one for each session, and only while it is true and not yet seen. */
export class Notices {
  /** By view key. Kept also because clicks on a notification that is no longer referenced would be lost. */
  private readonly listed = new Map<string, { state: Session['state']; notice: { close(): void } }>()

  /** Call with each good list and its news, also when alerts are off, so that nothing outdated stays listed. */
  update(sessions: readonly Session[], news: readonly Session[]): void {
    for (const [key, { state }] of this.listed) {
      const session = sessions.find((s) => viewKey(s) === key)
      // Only the state counts, because a waiting session stays blocked while Claude restarts its process.
      if (session?.state !== state || news.includes(session)) this.close(key)
    }
  }

  /** Replaces the session's previous one. */
  add(session: Session, notice: { close(): void }): void {
    const key = viewKey(session)
    this.close(key)
    this.listed.set(key, { state: session.state, notice })
  }

  /** Call with what the page shows, whenever the user can see it. */
  close(key: string | null): void {
    if (key === null) return
    this.listed.get(key)?.notice.close()
    this.listed.delete(key)
  }

  closeAll(): void {
    for (const key of this.listed.keys()) this.close(key)
  }
}
