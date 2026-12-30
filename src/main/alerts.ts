import type { Session } from '../shared/sessions'

/** Decides which sessions have started to need the user, by comparing each list with what was seen before. */
export class Alerts {
  private started = false
  private readonly states = new Map<string, Session['state']>()
  /** Waits that need no more alerts, with their reason. Null if the reason was not known, which covers any. */
  private readonly handled = new Map<string, string | null>()

  /** The sessions to alert about. The first list only shows how things were before the app started. */
  next(sessions: readonly Session[]): Session[] {
    const news = sessions.filter((session) => this.isNews(session))
    const first = !this.started
    this.started = true
    return first ? [] : news.filter((session) => !session.archived)
  }

  private isNews(session: Session): boolean {
    const { sessionId, state, live, waitingFor } = session
    const before = this.states.get(sessionId)
    this.states.set(sessionId, state)
    if (state !== 'blocked') {
      this.handled.delete(sessionId)
      return state === 'failed' && before !== undefined && before !== 'failed'
    }
    const handled = this.handled.get(sessionId)
    if (!live) {
      // Claude may start it again by itself. If it waited before we first saw it, that is the same old wait.
      if (before === undefined) this.handled.set(sessionId, null)
      return false
    }
    // A background session without a reason has no prompt yet, unless it was working, as when its login expires.
    // Those in a normal terminal may never give one.
    if (waitingFor === null && session.id !== null && before !== 'working') return false
    this.handled.set(sessionId, waitingFor)
    return handled === undefined || (handled !== null && handled !== waitingFor)
  }
}
