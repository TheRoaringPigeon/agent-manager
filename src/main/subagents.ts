import { open, readdir, readFile, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Session } from '../shared/sessions'
import type { Subagent, SubagentEntry, SubagentOutput } from '../shared/subagents'

// Claude Code's own files, whose format may change without notice. Only this file knows about it.
// `~/.claude` is the default place, and CLAUDE_CONFIG_DIR replaces it:
//   ~/.claude/projects/<project>/<session id>.jsonl                           what the session did, its title, branch and model
//   ~/.claude/projects/<project>/<session id>/subagents/agent-<id>.meta.json  what it is
//   ~/.claude/projects/<project>/<session id>/subagents/agent-<id>.jsonl      what it did

/** Where Claude keeps transcripts. `claude` follows the same variable, so the app must look in the same place. */
export function projectsFolder(env = process.env, home = homedir()): string {
  return join(env.CLAUDE_CONFIG_DIR || join(home, '.claude'), 'projects')
}

const PROJECTS = projectsFolder()

/** An interrupted subagent is never marked finished. Its commands can be silent for 10 minutes at most. */
const SILENT_FOR = 15 * 60_000

/** What a session waits for when it, or one of its subagents, wants permission. The subagent is silent until the user answers. */
const PERMISSION = 'permission prompt'

const MAX_TEXT = 20_000
const MAX_RESULT = 2_000

type Json = Record<string, unknown>
const isObject = (value: unknown): value is Json => typeof value === 'object' && value !== null
const text = (value: unknown) => (typeof value === 'string' && value ? value : null)
const cut = (value: string, max: number) => (value.length > max ? `${value.slice(0, max)}\n… (cut short)` : value)

/** Looks in every project, because how Claude names project folders is not documented. */
async function findInProjects(sessionId: string, projects: string, ...path: string[]): Promise<string | null> {
  if (!/^[\w-]+$/.test(sessionId)) return null
  for (const project of await readdir(projects).catch(() => [])) {
    const found = join(projects, project, ...path)
    if (await stat(found).then(() => true, () => false)) return found
  }
  return null
}

const findFolder = (sessionId: string, projects: string) => findInProjects(sessionId, projects, sessionId, 'subagents')

/**
 * What was found in each transcript, so that long ones are not read again and again. A title is kept
 * once found, even if Claude writes a new one later, because the session list soon has a name anyway.
 */
const titles = new Map<string, { size: number; title: string | null }>()

/**
 * The title Claude gives a session during its first reply. The session list gets a name only with the
 * second message, or never if the session is stopped before that. Null if there is no title yet.
 */
export async function readTitle(sessionId: string, projects = PROJECTS): Promise<string | null> {
  const path = await findInProjects(sessionId, projects, `${sessionId}.jsonl`)
  if (!path) return null
  try {
    const known = titles.get(path)
    if (known?.title || known?.size === (await stat(path)).size) return known.title
    const content = await readFile(path)
    let title: string | null = null
    for (const line of content.toString('utf8').split('\n')) {
      // Checked first, because parsing every line of a long transcript is slow.
      const item = line.includes('"ai-title"') ? parseLine(line) : null
      if (item?.type === 'ai-title') title = text(item.aiTitle) ?? title
    }
    titles.set(path, { size: content.length, title })
    return title
  } catch {
    return null
  }
}

/** Where each session's transcript was found. */
const transcripts = new Map<string, string>()

/**
 * A session's transcript, or null if it has none. That is not remembered, because a new session gets one with its first
 * message, and a reply missed then would later cost it the New badge.
 */
async function findTranscript(sessionId: string, projects: string): Promise<{ path: string; size: number; mtimeMs: number } | null> {
  const key = join(projects, sessionId)
  const statOf = (path: string | null | undefined) => (path ? stat(path).catch(() => null) : null)
  let path: string | null | undefined = transcripts.get(key)
  let found = await statOf(path)
  if (!found) {
    // Not found yet, or moved.
    path = await findInProjects(sessionId, projects, `${sessionId}.jsonl`)
    found = await statOf(path)
  }
  if (!path || !found) {
    transcripts.delete(key)
    return null
  }
  transcripts.set(key, path)
  return { path, size: found.size, mtimeMs: found.mtimeMs }
}

/** When a session last wrote to its transcript, which it does even when resumed without a message. Null if it has none. */
export async function lastActive(sessionId: string, projects = PROJECTS): Promise<number | null> {
  return (await findTranscript(sessionId, projects))?.mtimeMs ?? null
}

/** The last reply found in each transcript, so that one is read again only once it has changed. */
const replies = new Map<string, { size: number; mtimeMs: number; id: string | null }>()
/** Transcripts get long, but the last reply is near the end. */
const TAIL = 256 * 1024

/**
 * The id of the last thing Claude said in a session. Unlike the file's time, it stays the same when the session is
 * stopped or resumed without a message. Also set for a failed turn, whose error is saved as a reply. Null if not known.
 */
export async function lastReply(sessionId: string, projects = PROJECTS): Promise<string | null> {
  const found = await findTranscript(sessionId, projects)
  if (!found) return null
  const { path, size, mtimeMs } = found
  const known = replies.get(path)
  if (known?.size === size && known.mtimeMs === mtimeMs) return known.id
  try {
    const id = await findLastReply(path, size)
    replies.set(path, { size, mtimeMs, id })
    return id
  } catch {
    return null
  }
}

async function findLastReply(path: string, size: number): Promise<string | null> {
  let id: string | null = null
  await readBackwards(path, size, size, (line) => {
    // Checked first, because parsing every line is slow.
    const item = line.includes('"assistant"') ? parseLine(line) : null
    if (item?.type === 'assistant') id = text(item.uuid)
    return id !== null
  })
  return id
}

/** Whether each session was interrupted, so that a transcript is read again only once it has changed. */
const interruptions = new Map<string, { size: number; mtimeMs: number; interrupted: boolean }>()

/** What Claude writes as a message from the user when they press Escape. It can go on, as in "by user for tool use]". */
const INTERRUPTED = '[Request interrupted by user'

/**
 * How the entries start that Claude writes as messages from the user for a command such as /model, which it runs without
 * asking the model. One that does ask it makes the session busy, and a reply follows.
 */
const COMMAND = /^<(command-name|command-message|local-command-)/

/** Whether the user interrupted a session and nothing was said since. False if that is not known. */
export async function wasInterrupted(sessionId: string, projects = PROJECTS): Promise<boolean> {
  const found = await findTranscript(sessionId, projects)
  if (!found) return false
  const { path, size, mtimeMs } = found
  const known = interruptions.get(path)
  if (known?.size === size && known.mtimeMs === mtimeMs) return known.interrupted
  try {
    let interrupted = false
    await readBackwards(path, size, size, (line) => {
      // Checked first, because parsing every line is slow.
      const item = line.includes('"user"') || line.includes('"assistant"') ? parseLine(line) : null
      if (!item || (item.type !== 'user' && item.type !== 'assistant') || item.isSidechain === true) return false
      const said = item.type === 'user' && isObject(item.message) ? saidText(item.message.content) : ''
      if (item.type === 'user' && (item.isMeta === true || COMMAND.test(said))) return false
      interrupted = said.startsWith(INTERRUPTED)
      return true
    })
    interruptions.set(path, { size, mtimeMs, interrupted })
    return interrupted
  } catch {
    return false
  }
}

/** The first text in a message, which is a plain string or a list of blocks. */
function saidText(content: unknown): string {
  if (!Array.isArray(content)) return text(content) ?? ''
  return text(content.find((block) => isObject(block) && block.type === 'text')?.text) ?? ''
}

/** Gives each line to `found`, last one first, until that returns true. Lines may be given again as it reads further back, up to `limit` bytes. */
async function readBackwards(path: string, size: number, limit: number, found: (line: string) => boolean): Promise<void> {
  const file = await open(path)
  try {
    for (let length = Math.min(TAIL, size); ; length = Math.min(length * 4, size)) {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(length), 0, length, size - length)
      // The first line may be cut off, and is then skipped like one that is still being written.
      if (buffer.toString('utf8', 0, bytesRead).split('\n').reverse().some(found) || length >= Math.min(limit, size)) return
    }
  } finally {
    await file.close()
  }
}

type Details = Pick<Session, 'branch' | 'model'>
const details = new Map<string, Details & { size: number; mtimeMs: number }>()

/**
 * The Git branch and the model as of a session's last messages. A switch shows once something is written after it.
 * Null for what is not known, and for the branch if the folder is not in a repo or no branch is checked out.
 */
export async function readDetails(sessionId: string, projects = PROJECTS): Promise<Details> {
  const found = await findTranscript(sessionId, projects)
  if (!found) return { branch: null, model: null }
  const { path, size, mtimeMs } = found
  const known = details.get(path)
  if (known?.size === size && known.mtimeMs === mtimeMs) return { branch: known.branch, model: known.model }
  let branch: string | undefined
  let model: string | undefined
  try {
    // Only the first read looks far back. Later ones keep what is known if the end does not say.
    await readBackwards(path, size, known ? TAIL : size, (line) => {
      // Checked first, because parsing every line is slow.
      const item = line.includes('"gitBranch"') || line.includes('"assistant"') ? parseLine(line) : null
      if (typeof item?.gitBranch === 'string') branch ??= item.gitBranch
      // Claude Code's own messages, such as errors, name a model like "<synthetic>".
      const by = item?.type === 'assistant' && isObject(item.message) ? text(item.message.model) : null
      if (by && !by.startsWith('<')) model ??= by
      return branch !== undefined && model !== undefined
    })
  } catch {
    return { branch: known?.branch ?? null, model: known?.model ?? null }
  }
  const next = {
    branch: branch === undefined ? known?.branch ?? null : branch === 'HEAD' ? null : branch || null,
    model: model ?? known?.model ?? null
  }
  details.set(path, { ...next, size, mtimeMs })
  return next
}

interface Found {
  subagent: Subagent
  startedAt: number
  recent: boolean
}

async function readOne(folder: string, id: string, now: number): Promise<Found | null> {
  try {
    const meta: unknown = JSON.parse(await readFile(join(folder, `agent-${id}.meta.json`), 'utf8'))
    if (!isObject(meta)) return null
    const transcript = await stat(join(folder, `agent-${id}.jsonl`)).catch(() => null)
    const type = text(meta.agentType) ?? 'subagent'
    return {
      subagent: {
        id,
        parentId: text(meta.parentAgentId),
        type,
        description: text(meta.description) ?? type,
        state: meta.finished === true ? 'finished' : 'stopped'
      },
      startedAt: transcript?.birthtimeMs ?? now,
      recent: !transcript || now - transcript.mtimeMs < SILENT_FOR
    }
  } catch {
    // Being written, or in a format we do not know.
    return null
  }
}

/** A session's subagents, oldest first. */
export async function readSubagents(session: Pick<Session, 'sessionId' | 'live' | 'waitingFor'>, projects = PROJECTS, now = Date.now()): Promise<Subagent[]> {
  const folder = await findFolder(session.sessionId, projects)
  if (!folder) return []
  const ids = (await readdir(folder).catch(() => [])).flatMap((name) => /^agent-([\w-]+)\.meta\.json$/.exec(name)?.[1] ?? [])
  const found = (await Promise.all(ids.map((id) => readOne(folder, id, now)))).filter((f) => f !== null)
  if (session.live) {
    const byId = new Map(found.map((f) => [f.subagent.id, f.subagent]))
    for (const { subagent, recent } of found) {
      // One that waits for its own subagent is silent, but still working.
      let next = recent || session.waitingFor === PERMISSION ? subagent : undefined
      while (next?.state === 'stopped') {
        next.state = 'working'
        next = byId.get(next.parentId ?? '')
      }
    }
  }
  return found.sort((a, b) => a.startedAt - b.startedAt).map((f) => f.subagent)
}

/** What a subagent has done so far. Null if its transcript still has the size given. */
export async function readSubagentOutput(sessionId: string, id: string, size: number, projects = PROJECTS): Promise<SubagentOutput | null> {
  const folder = await findFolder(sessionId, projects)
  if (!folder || !/^[\w-]+$/.test(id)) throw new Error('This subagent has no output any more.')
  const path = join(folder, `agent-${id}.jsonl`)
  if ((await stat(path)).size === size) return null
  const content = await readFile(path)
  return { size: content.length, entries: parseTranscript(content.toString('utf8')) }
}

export function parseTranscript(content: string): SubagentEntry[] {
  const entries: SubagentEntry[] = []
  const tools = new Map<unknown, Extract<SubagentEntry, { kind: 'tool' }>>()
  for (const line of content.split('\n')) {
    const item = parseLine(line)
    if (!item || !isObject(item.message)) continue
    const said = item.message.content
    if (item.type === 'user' && typeof said === 'string') {
      // Later ones marked as meta are reminders that Claude Code adds by itself.
      if (item.isMeta !== true || entries.length === 0) entries.push({ kind: 'task', text: cut(said, MAX_TEXT) })
    }
    if (!Array.isArray(said)) continue
    for (const block of said) {
      if (!isObject(block)) continue
      if (item.type === 'assistant' && block.type === 'text' && text(block.text)) {
        entries.push({ kind: 'text', text: cut(String(block.text), MAX_TEXT) })
      } else if (item.type === 'assistant' && block.type === 'tool_use') {
        const input = isObject(block.input) ? block.input : {}
        const report = block.name === 'SubagentHandback' ? text(input.message) : null
        if (report) {
          entries.push({ kind: 'report', text: cut(report, MAX_TEXT) })
        } else {
          const tool = { kind: 'tool' as const, name: text(block.name) ?? 'Tool', summary: summarize(input), result: null, failed: false }
          tools.set(block.id, tool)
          entries.push(tool)
        }
      } else if (block.type === 'tool_result') {
        const tool = tools.get(block.tool_use_id)
        if (tool) Object.assign(tool, { result: cut(resultText(block.content), MAX_RESULT), failed: block.is_error === true })
      }
    }
  }
  return entries
}

/** Null for a line that is still being written. */
function parseLine(line: string): Json | null {
  try {
    const item: unknown = JSON.parse(line)
    return isObject(item) ? item : null
  } catch {
    return null
  }
}

function summarize(input: Json): string {
  const known = ['description', 'command', 'file_path', 'pattern', 'url', 'query'].map((key) => text(input[key])).find(Boolean)
  return cut(known ?? (Object.keys(input).length > 0 ? JSON.stringify(input) : ''), 300)
}

function resultText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  return content.map((part) => (isObject(part) ? text(part.text) ?? `[${String(part.type)}]` : '')).join('\n')
}
