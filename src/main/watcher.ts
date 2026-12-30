import type { Session, Snapshot } from '../shared/sessions'

/** Re-reads the session list on a timer and reports it when something changed. */
export class SessionWatcher {
  latest: Snapshot | null = null
  /** From the last good read, because the board keeps showing them while reads fail. */
  sessions: Session[] = []
  /** Set only while waiting between reads. */
  private timer: NodeJS.Timeout | undefined
  private stopped = true

  constructor(
    private readonly read: () => Promise<Snapshot>,
    private readonly onChange: (snapshot: Snapshot) => void,
    /** Asked before each wait, so it can depend on whether the window is visible. */
    private readonly delay: () => number
  ) {}

  start(): void {
    if (!this.stopped) return
    this.stopped = false
    void this.tick()
  }

  stop(): void {
    this.stopped = true
    clearTimeout(this.timer)
    this.timer = undefined
  }

  /** Reads now instead of waiting. Does nothing during a read or when stopped, so there is only one loop. */
  refresh(): void {
    if (!this.timer) return
    clearTimeout(this.timer)
    void this.tick()
  }

  /** Reports a change the app itself made, without waiting for a read. */
  setArchived(sessionId: string, archived: boolean): void {
    this.sessions = this.sessions.map((s) => (s.sessionId === sessionId ? { ...s, archived } : s))
    if (!this.latest?.ok) return
    this.latest = { ok: true, sessions: this.sessions }
    this.onChange(this.latest)
  }

  /** The next read is scheduled only after this one ends, so slow reads never pile up. */
  private async tick(): Promise<void> {
    this.timer = undefined
    const next = await this.read()
    if (this.stopped) return
    if (next.ok) this.sessions = next.sessions
    if (JSON.stringify(next) !== JSON.stringify(this.latest)) {
      this.latest = next
      this.onChange(next)
    }
    this.timer = setTimeout(() => void this.tick(), this.delay())
  }
}
