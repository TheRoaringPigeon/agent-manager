import { useState } from 'react'
import type { Session } from '../../shared/sessions'
import { timeAgo } from '../../shared/time'
import { useNow } from './Board'
import { labelFor } from './labels'

/** The sessions the user took off the board, newest first. */
export function Archived({ sessions }: { sessions: Session[] }) {
  const now = useNow()
  const [search, setSearch] = useState('')
  const [problem, setProblem] = useState<string>()
  const wanted = search.trim().toLowerCase()
  const found = sessions
    .filter((s) => `${s.name}\n${s.cwd}`.toLowerCase().includes(wanted))
    .sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))

  const restore = async (session: Session) => {
    const result = session.id === null ? { ok: false as const, detail: 'It belongs to another terminal.' } : await window.agentManager.restoreSession(session.id)
    setProblem(result.ok ? undefined : `Could not restore "${session.name}". ${result.detail}`)
  }

  return (
    <div className="scroll archived">
      {sessions.length > 0 && (
        <input type="search" aria-label="Search archived sessions" placeholder="Search by name or folder"
          value={search} onChange={(event) => setSearch(event.target.value)} />
      )}
      {problem && <p className="problem" role="alert">{problem}</p>}
      {found.length === 0 && <p>{sessions.length === 0 ? 'Nothing archived. Stop a session to archive it.' : 'No archived session matches.'}</p>}
      <ul>
        {found.map((session) => (
          <li key={session.sessionId}>
            <div>
              <span className="name">{session.name}</span>
              <span className="path">{session.cwd}</span>
              <span className="path">{labelFor(session)}{session.startedAt !== null && ` · started ${timeAgo(session.startedAt, now)}`}</span>
            </div>
            <button aria-label={`Restore ${session.name}`} onClick={() => void restore(session)}>Restore</button>
          </li>
        ))}
      </ul>
    </div>
  )
}
