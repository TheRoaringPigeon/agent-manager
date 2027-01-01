import { existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import type { Session } from '../shared/sessions'
import type { Subagent, SubagentEntry } from '../shared/subagents'
import type { Backend } from './backend'
import type { Ides } from './ides'
import type { FindRepository } from './repositories'
import type { Updater } from './updates'

const startedAt = Date.now()
const session = (n: number, folder: string, name: string, rest: Partial<Session>): Session => ({
  sessionId: `demo-${n}`,
  id: `0000000${n}`,
  name,
  cwd: `C:\\dev\\${folder}`,
  state: 'done',
  live: true,
  archived: false,
  isNew: false,
  waitingFor: null,
  startedAt: startedAt - n * 17 * 60_000,
  branch: 'main',
  model: 'claude-opus-5-6',
  hasConversation: true,
  subagents: [],
  ...rest
})

const subagent = (id: string, type: string, description: string, state: Subagent['state'], parentId: string | null = null): Subagent =>
  ({ id, type, description, state, parentId })

let sessions: Session[] = [
  session(1, 'recipe-box', 'Add search to the recipe list', {
    state: 'working',
    branch: 'feat/recipe-search',
    subagents: [
      subagent('a1', 'Explore', 'Find where recipes are loaded', 'finished'),
      subagent('a2', 'general-purpose', 'Build the search box', 'working'),
      subagent('a3', 'general-purpose', 'Compare search libraries', 'stopped'),
      subagent('a4', 'Explore', 'Check how other inputs are styled', 'working', 'a2')
    ]
  }),
  session(2, 'recipe-box', 'Choose a database', { state: 'blocked', waitingFor: 'input needed' }),
  session(3, 'recipe-box', 'Fix the broken image upload on large photos taken with a phone', { branch: 'fix/128-image-upload-fails-on-large-photos-taken-with-a-phone' }),
  session(4, 'weather-station', 'Read the humidity sensor', { state: 'blocked', waitingFor: 'permission prompt' }),
  session(5, 'weather-station', 'Chart daily rainfall', { state: 'failed' }),
  session(6, 'Weather-Station', 'Explain the logging setup', {
    state: 'working', id: null, subagents: [subagent('b1', 'Explore', 'List every log file', 'finished')]
  }),
  session(7, 'notes', 'Tidy up old notes', { state: 'stopped', live: false, branch: null, model: 'claude-haiku-5-5' }),
  session(8, 'notes', 'Session with a state we do not know', { state: 'unknown' })
]

const change = (id: string, rest: Partial<Session>) => {
  sessions = sessions.map((s) => (s.id === id ? { ...s, ...rest } : s))
}

const OUTPUT: SubagentEntry[] = [
  { kind: 'task', text: 'Find every place that loads recipes and say which one the list uses.' },
  { kind: 'text', text: 'I will search for the loader first.' },
  { kind: 'tool', name: 'Grep', summary: 'loadRecipes', result: 'src/list.ts:12\nsrc/print.ts:40', failed: false },
  { kind: 'tool', name: 'Read', summary: 'src/lost.ts', result: 'File does not exist.', failed: true },
  { kind: 'report', text: 'The list uses loadRecipes in src/list.ts. Printing has its own copy.' }
]

/**
 * Stands in for Claude in a real terminal: repeats each line, and closes on "exit". After "ask" the session soon needs
 * the user, to try alerts. After "work" it works and soon finishes, to try the New badge. It runs on its own, so it
 * reports both by creating a file.
 */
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
        if (line === 'ask' || line === 'work') require('node:fs').writeFileSync(process.argv[2] + line, '')
        stdout.write('\\r\\nYou said: ' + line + '\\r\\n> ')
        line = ''
      } else if (key >= ' ') { line += key; stdout.write(key) }
      previous = key
    }
  })
`

/** Stands in for Claude's trust prompt. It runs on its own, so it reports a yes by creating a file. */
const PRETEND_TRUST = `
  const { stdin, stdout } = process
  stdin.setRawMode(true)
  stdout.write('Demo trust prompt\\r\\nTrust this folder?\\r\\n' + process.argv[1] + '\\r\\n\\r\\ny: yes, n: no\\r\\n')
  stdin.on('data', (key) => {
    if (String(key) === 'y') require('node:fs').writeFileSync(process.argv[2], '')
    if ('yn'.includes(String(key))) process.exit()
  })
`
/** Claude refuses to start here for a reason the trust prompt cannot solve. */
const DEMO_HOME = 'C:\\Users\\demo'
const said = (id: string) => join(tmpdir(), `agent-manager-demo-${process.pid}-${id}-`)
/** Leaves time to close the session or switch to another program first. */
const REPLY_DELAY = 3_000
const SAID_YES = join(tmpdir(), `agent-manager-demo-${process.pid}`)
let trustsNotes = false

// Electron cannot run in a console itself. npm, which starts the demo, says where Node is.
const node = process.env.npm_node_execpath ?? 'node.exe'

/** Invented sessions for `npm run demo`, so screenshots and tests never show real work or run Claude. */
export const demoBackend: Backend = {
  async readSessions() {
    for (const { id } of sessions) {
      if (!id) continue
      const told = (word: string) => {
        const file = said(id) + word
        if (!existsSync(file)) return false
        rmSync(file)
        return true
      }
      if (told('ask')) setTimeout(() => change(id, { state: 'blocked', waitingFor: 'input needed' }), REPLY_DELAY)
      if (told('work')) {
        change(id, { state: 'working', waitingFor: null })
        setTimeout(() => change(id, { state: 'done' }), REPLY_DELAY)
      }
    }
    return { ok: true, sessions }
  },
  attachCommand(id) {
    change(id, { live: true })
    return { file: node, args: ['-e', PRETEND_CLAUDE, id, said(id)] }
  },
  trustCommand: (cwd) => ({ file: node, args: ['-e', PRETEND_TRUST, cwd, SAID_YES] }),
  async startSession(cwd) {
    // Claude takes a moment too, which leaves time to cancel.
    await wait(300)
    if (existsSync(SAID_YES)) {
      trustsNotes = true
      rmSync(SAID_YES)
    }
    if (cwd.endsWith('notes') && !trustsNotes) return { ok: false, detail: 'Workspace not trusted.', untrusted: true }
    if (cwd === DEMO_HOME) return { ok: false, detail: 'Workspace not trusted. The home directory is trusted one session at a time.' }
    const n = sessions.length + 1
    const id = n.toString(16).padStart(8, '0')
    sessions = [...sessions, { ...session(n, '', 'New session', { state: 'blocked', branch: null, model: null }), id, cwd, startedAt: Date.now() }]
    return { ok: true, id }
  },
  lastActive: async () => null,
  lastReply: async () => null,
  async readSubagentOutput(_sessionId, subagentId, size) {
    // The working one does another step every second.
    const seconds = subagentId === 'a2' ? Math.floor((Date.now() - startedAt) / 1000) : 0
    if (seconds + 1 === size) return null
    const news = Array.from({ length: seconds }, (_, i): SubagentEntry[] => [
      { kind: 'text', text: `Step ${i + 1} is done.` },
      { kind: 'tool', name: 'Bash', summary: 'npm test', result: 'search box: passed\nrecipe list: passed', failed: false }
    ]).flat()
    return { size: seconds + 1, entries: subagentId === 'a2' ? [...OUTPUT.slice(0, 3), ...news] : OUTPUT }
  },
  async stopSession(id) {
    // Like Claude, only interrupted work counts as stopped.
    const working = sessions.some((s) => s.id === id && s.state === 'working')
    change(id, { live: false, ...(working && { state: 'stopped' }) })
    return { ok: true }
  }
}

/** Opens nothing. One always fails, to show how that looks. */
export const demoIdes: Ides = {
  list: () => [{ id: 'vscode', name: 'VS Code' }, { id: 'cursor', name: 'Cursor' }],
  open: async (id, folder) => (id === 'cursor' ? { ok: false, detail: `This folder no longer exists: ${folder}` } : { ok: true })
}

/** One site for each folder, and none for the others. One branch is not pushed. */
export const demoFindRepository: FindRepository = async (folder, branch) => {
  const showsBranch = branch !== null && branch !== 'feat/recipe-search'
  if (/recipe-box/i.test(folder)) return { site: 'GitHub', url: 'https://github.com/demo/recipe-box', showsBranch }
  if (/weather-station/i.test(folder)) return { site: 'GitLab', url: 'https://gitlab.com/demo/weather-station', showsBranch }
  return null
}

/** Opens nothing. One site always fails, to show how that looks. */
export const demoOpenPage = async (url: string): Promise<void> => {
  if (url.includes('gitlab')) throw new Error('No browser was found.')
}

/** Used only with `--update`. Installs nothing, which also shows how a failure looks. */
export const demoUpdater: Updater = {
  check: async () => '9.9.9',
  async download(onProgress) {
    for (let percent = 0; percent <= 100; percent += 5) {
      onProgress(percent)
      await wait(100)
    }
  },
  install: async () => { throw new Error('The demo installs nothing.') }
}
