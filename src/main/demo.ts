import type { Session, Snapshot } from '../shared/sessions'

/** Invented sessions for `npm run demo`, so screenshots and tests never show real work. */
export async function readDemoSessions(): Promise<Snapshot> {
  return { ok: true, sessions: SESSIONS }
}

const startedAt = Date.now()
const session = (n: number, folder: string, name: string, rest: Partial<Session>): Session => ({
  sessionId: `demo-${n}`,
  id: `0000000${n}`,
  name,
  cwd: `C:\\dev\\${folder}`,
  state: 'done',
  waitingFor: null,
  startedAt: startedAt - n * 17 * 60_000,
  ...rest
})

const SESSIONS: Session[] = [
  session(1, 'recipe-box', 'Add search to the recipe list', { state: 'working' }),
  session(2, 'recipe-box', 'Choose a database', { state: 'blocked', waitingFor: 'input needed' }),
  session(3, 'recipe-box', 'Fix the broken image upload on large photos taken with a phone', {}),
  session(4, 'weather-station', 'Read the humidity sensor', { state: 'blocked', waitingFor: 'permission prompt' }),
  session(5, 'weather-station', 'Chart daily rainfall', { state: 'failed' }),
  session(6, 'Weather-Station', 'Explain the logging setup', { state: 'working', id: null }),
  session(7, 'notes', 'Tidy up old notes', { state: 'stopped' }),
  session(8, 'notes', 'Session with a state we do not know', { state: 'unknown' })
]
