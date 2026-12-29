import { setTimeout as wait } from 'node:timers/promises'
import type { Session } from '../shared/sessions'
import type { Backend } from './backend'

const startedAt = Date.now()
const session = (n: number, folder: string, name: string, rest: Partial<Session>): Session => ({
  sessionId: `demo-${n}`,
  id: `0000000${n}`,
  name,
  cwd: `C:\\dev\\${folder}`,
  state: 'done',
  live: true,
  waitingFor: null,
  startedAt: startedAt - n * 17 * 60_000,
  ...rest
})

let sessions: Session[] = [
  session(1, 'recipe-box', 'Add search to the recipe list', { state: 'working' }),
  session(2, 'recipe-box', 'Choose a database', { state: 'blocked', waitingFor: 'input needed' }),
  session(3, 'recipe-box', 'Fix the broken image upload on large photos taken with a phone', {}),
  session(4, 'weather-station', 'Read the humidity sensor', { state: 'blocked', waitingFor: 'permission prompt' }),
  session(5, 'weather-station', 'Chart daily rainfall', { state: 'failed' }),
  session(6, 'Weather-Station', 'Explain the logging setup', { state: 'working', id: null }),
  session(7, 'notes', 'Tidy up old notes', { state: 'stopped', live: false }),
  session(8, 'notes', 'Session with a state we do not know', { state: 'unknown' })
]

const change = (id: string, rest: Partial<Session>) => {
  sessions = sessions.map((s) => (s.id === id ? { ...s, ...rest } : s))
}

/** Stands in for Claude in a real terminal: repeats each line, and closes on "exit". */
const PRETEND_CLAUDE = `
  const { stdin, stdout } = process
  let line = ''
  let previous = ''
  stdin.setRawMode(true)
  stdout.write('Demo terminal for ' + process.argv[1] + '\\r\\n> ')
  stdout.on('resize', () => stdout.write('\\r\\n[' + stdout.columns + ' columns]\\r\\n> ' + line))
  stdin.on('data', (data) => {
    for (const key of String(data)) {
      if (key === '\\r' && previous === '\\x1b') {
        line += ' / '
        stdout.write(' / ')
      } else if (key === '\\r') {
        if (line === 'exit') process.exit()
        stdout.write('\\r\\nYou said: ' + line + '\\r\\n> ')
        line = ''
      } else if (key >= ' ') { line += key; stdout.write(key) }
      previous = key
    }
  })
`

/** Invented sessions for `npm run demo`, so screenshots and tests never show real work or run Claude. */
export const demoBackend: Backend = {
  readSessions: async () => ({ ok: true, sessions }),
  attachCommand(id) {
    change(id, { live: true })
    // Electron cannot run in a console itself. npm, which starts the demo, says where Node is.
    return { file: process.env.npm_node_execpath ?? 'node.exe', args: ['-e', PRETEND_CLAUDE, id] }
  },
  async startSession(cwd) {
    // Claude takes a moment too, which leaves time to cancel.
    await wait(300)
    if (cwd.endsWith('notes')) return { ok: false, detail: 'Workspace not trusted. (Invented problem for the demo.)' }
    const n = sessions.length + 1
    const id = n.toString(16).padStart(8, '0')
    sessions = [...sessions, { ...session(n, '', 'New session', { state: 'blocked' }), id, cwd, startedAt: Date.now() }]
    return { ok: true, id }
  },
  async stopSession(id) {
    // Like Claude, only interrupted work counts as stopped.
    const working = sessions.some((s) => s.id === id && s.state === 'working')
    change(id, { live: false, ...(working && { state: 'stopped' }) })
    return { ok: true }
  }
}
