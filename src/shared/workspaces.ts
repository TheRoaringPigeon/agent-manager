import type { Session } from './sessions'

export interface Workspace {
  key: string
  name: string
  path: string
  sessions: Session[]
}

const trimmed = (path: string) => path.replace(/[\\/]+$/, '') || path

/** Windows paths ignore case and accept either slash, so `C:\Dev` and `c:/dev/` are one folder. */
export const folderKey = (path: string) => trimmed(path).replaceAll('/', '\\').toLowerCase()

/** One entry per folder, sorted by name; newest session first within each. */
export function groupByFolder(sessions: readonly Session[]): Workspace[] {
  const groups = new Map<string, Workspace>()
  for (const session of sessions) {
    const key = folderKey(session.cwd)
    let group = groups.get(key)
    if (!group) {
      const path = trimmed(session.cwd)
      group = { key, path, name: path.split(/[\\/]/).pop() || path, sessions: [] }
      groups.set(key, group)
    }
    group.sessions.push(session)
  }
  for (const group of groups.values()) {
    group.sessions.sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))
  }
  return [...groups.values()].sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key))
}
