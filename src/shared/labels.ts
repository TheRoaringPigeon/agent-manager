import type { Session, SessionState } from './sessions'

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

/** Turns `claude-opus-5-6` into "Opus 5.6". An id in any other form is shown as it is. */
export function modelName(id: string): string {
  const [, family, major, minor] = /^claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?:-\d{8})?$/.exec(id) ?? []
  if (!family) return id
  return `${family[0]!.toUpperCase()}${family.slice(1)} ${major}${minor ? `.${minor}` : ''}`
}

export function labelFor({ state, waitingFor }: Session): string {
  if (state === 'blocked' && waitingFor) return WAITING_LABELS.get(waitingFor) ?? waitingFor
  return STATE_LABELS[state]
}
