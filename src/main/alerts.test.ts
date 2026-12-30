import { beforeEach, describe, expect, it } from 'vitest'
import type { Session } from '../shared/sessions'
import { Alerts } from './alerts'

const session = (rest: Partial<Session> = {}): Session => ({
  sessionId: 'a', id: '0000000a', name: 'n', cwd: 'C:\\dev', state: 'working', live: true, archived: false,
  isNew: false,
  waitingFor: null, startedAt: null, subagents: [], ...rest
})
const asks = session({ state: 'blocked', waitingFor: 'input needed' })
const wantsPermission = session({ state: 'blocked', waitingFor: 'permission prompt' })
const ended = session({ state: 'blocked', live: false })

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
    const idle = session({ state: 'blocked' })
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

  it('ignores a failure it did not see happen, and archived sessions', () => {
    alerts.next([])
    expect(reads(session({ state: 'failed' }), session(), session({ state: 'failed', archived: true }))).toEqual([false, false, false])
  })

  it('alerts about a waiting session in a normal terminal, whether or not it says why', () => {
    const elsewhere = { id: null, state: 'blocked' } as const
    expect(reads(session({ id: null }), session(elsewhere), session(elsewhere))).toEqual([false, true, false])
  })
})
