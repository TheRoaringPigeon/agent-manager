import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Session } from '../shared/sessions'
import { FIRST_PREFERENCES } from '../shared/preferences'
import { Alerts, Notices, wantsAlert } from './alerts'

const session = (rest: Partial<Session> = {}): Session => ({
  sessionId: 'a', id: '0000000a', name: 'n', cwd: 'C:\\dev', state: 'working', live: true, archived: false,
  isNew: false,
  waitingFor: null, startedAt: null, branch: null, model: null, hasConversation: true, subagents: [], ...rest
})
const asks = session({ state: 'blocked', waitingFor: 'input needed' })
const wantsPermission = session({ state: 'blocked', waitingFor: 'permission prompt' })
const ended = session({ state: 'blocked', live: false })
const idle = session({ state: 'blocked' })

let alerts: Alerts
/** Which reads caused an alert. */
const reads = (...list: Session[]) => list.map((s) => alerts.next([s]).length === 1)
beforeEach(() => { alerts = new Alerts() })

describe('Alerts', () => {
  it('alerts once for each wait', () => {
    expect(reads(session(), asks, asks, session(), asks)).toEqual([false, true, false, false, true])
  })

  it('alerts again if the reason changes', () => {
    expect(reads(session(), asks, wantsPermission, wantsPermission)).toEqual([false, true, true, false])
  })

  it('says nothing about how things were when the app started', () => {
    expect(reads(asks, asks, session(), asks)).toEqual([false, false, false, true])
  })

  it('alerts about a session first seen while it waits', () => {
    alerts.next([])
    expect(alerts.next([asks])).toEqual([asks])
  })

  it('ignores a new session without a prompt', () => {
    alerts.next([])
    expect(reads(idle, session(), asks)).toEqual([false, false, true])
  })

  it('does not repeat itself when Claude restarts the process of a waiting session', () => {
    expect(reads(session(), asks, ended, session({ state: 'blocked' }), asks)).toEqual([false, true, false, false, false])
  })

  it('alerts once when a working session stops without saying why', () => {
    const noReason = session({ state: 'blocked' })
    expect(reads(session(), noReason, noReason, asks)).toEqual([false, true, false, false])
  })

  it('alerts about a wait whose process ended before it was announced', () => {
    expect(reads(session(), ended, asks, asks)).toEqual([false, false, true, false])
  })

  it('does not alert about a wait from before the app started once its process is back', () => {
    expect(reads(ended, asks, asks, session(), asks)).toEqual([false, false, false, false, true])
  })

  it('alerts when a session fails, but not when it finishes or is stopped', () => {
    const failed = session({ state: 'failed', live: false })
    expect(reads(session(), failed, failed)).toEqual([false, true, false])
    expect(reads(session(), session({ state: 'done' }), session(), session({ state: 'stopped' }))).toEqual([false, false, false, false])
  })

  it('alerts once about each result the user has not seen', () => {
    const result = session({ state: 'done', isNew: true })
    const seen = session({ state: 'done' })
    expect(reads(session(), result, result, seen, seen)).toEqual([false, true, false, false, false])
    // Worked again, also if the app did not notice that.
    expect(reads(session(), result)).toEqual([false, true])
    expect(reads(seen, result)).toEqual([false, true])
  })

  it('says nothing about results from before the app started, or of archived sessions', () => {
    const result = session({ state: 'done', isNew: true })
    expect(reads(result, result)).toEqual([false, false])
    expect(reads(session(), { ...result, archived: true })).toEqual([false, false])
  })

  it('ignores a failure it did not see happen, and archived sessions', () => {
    alerts.next([])
    expect(reads(session({ state: 'failed' }), session(), session({ state: 'failed', archived: true }))).toEqual([false, false, false])
  })

  it('alerts about a waiting session in a normal terminal, whether or not it says why', () => {
    const elsewhere = { id: null, state: 'blocked' } as const
    expect(reads(session({ id: null }), session(elsewhere), session(elsewhere))).toEqual([false, true, false])
  })

  it('alerts about the first question after the user resumes a session', () => {
    // Waiting since before the app started, and waiting since an alert about the same reason.
    for (const before of [[ended], [session(), asks, ended]]) {
      alerts = new Alerts()
      reads(...before)
      alerts.resumed('0000000a')
      // It may be listed as not running for a moment longer.
      expect(reads(ended, idle, asks, asks)).toEqual([false, false, true, false])
    }
  })

  it('tells two entries of one conversation apart', () => {
    const done = session({ id: '0000000b', state: 'done' })
    alerts.next([done, session()])
    expect(alerts.next([done, asks])).toEqual([asks])
    for (const list of [[done, asks], [asks, done], [done, asks]]) expect(alerts.next(list)).toEqual([])
  })
})

describe('wantsAlert', () => {
  it.each([['blocked', 'alertBlocked'], ['failed', 'alertFailed'], ['done', 'alertFinished']] as const)('goes by its own choice when a session is %s', (state, name) => {
    const none = { ...FIRST_PREFERENCES, alertBlocked: false, alertFailed: false, alertFinished: false }
    expect(wantsAlert(none, state)).toBe(false)
    expect(wantsAlert({ ...none, [name]: true }, state)).toBe(true)
  })
})

describe('Notices', () => {
  const failed = session({ state: 'failed', live: false })
  const other = session({ id: '0000000b' })
  let notices: Notices
  /** Lists a notification and gives its close(). */
  const add = (about: Session) => {
    const close = vi.fn()
    notices.add(about, { close })
    return close
  }
  beforeEach(() => { notices = new Notices() })

  it('keeps one for each session', () => {
    const first = add(asks)
    const second = add(wantsPermission)
    const others = add({ ...asks, id: other.id })
    expect(first).toHaveBeenCalledOnce()
    expect(second).not.toHaveBeenCalled()
    expect(others).not.toHaveBeenCalled()
  })

  it.each([
    ['works again', asks, [session()]],
    ['is done', asks, [session({ state: 'done' })]],
    ['has failed instead', asks, [failed]],
    ['is gone', asks, [other]],
    ['runs again after it failed', failed, [session()]]
  ])('closes it once the session %s', (_name, about, list) => {
    const close = add(about)
    notices.update(list, [])
    notices.update(list, [])
    expect(close).toHaveBeenCalledOnce()
  })

  it('closes it when the session asks something else, even if that is not shown', () => {
    const close = add(asks)
    notices.update([wantsPermission], [wantsPermission])
    expect(close).toHaveBeenCalledOnce()
  })

  it('keeps it while the session still waits or is failed, also while Claude restarts its process', () => {
    const waiting = add(asks)
    for (const read of [asks, ended, idle, asks]) notices.update([read], [])
    expect(waiting).not.toHaveBeenCalled()
    notices = new Notices()
    const failure = add(failed)
    notices.update([failed, other], [other])
    expect(failure).not.toHaveBeenCalled()
  })

  it('closes it when the user opens that session, not another or the board', () => {
    const close = add(asks)
    notices.close(null)
    notices.close('0000000b')
    expect(close).not.toHaveBeenCalled()
    notices.close('0000000a')
    notices.close('0000000a')
    expect(close).toHaveBeenCalledOnce()
  })

  it('closes all that are listed when the app ends', () => {
    const closes = [add(asks), add({ ...asks, id: other.id })]
    notices.closeAll()
    notices.closeAll()
    for (const close of closes) expect(close).toHaveBeenCalledOnce()
  })
})
