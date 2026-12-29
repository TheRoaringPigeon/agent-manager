import type { Session, SessionState } from '../../shared/sessions'

const STATE_LABELS: Record<SessionState, string> = {
  working: 'Working',
  blocked: 'Waiting for you',
  done: 'Finished',
  failed: 'Failed',
  stopped: 'Stopped',
  unknown: 'Unknown status'
}

const WAITING_LABELS = new Map([
  ['input needed', 'Asked you a question'],
  ['permission prompt', 'Needs your permission']
])

export function labelFor({ state, waitingFor }: Session): string {
  if (state === 'blocked' && waitingFor) return WAITING_LABELS.get(waitingFor) ?? waitingFor
  return STATE_LABELS[state]
}
