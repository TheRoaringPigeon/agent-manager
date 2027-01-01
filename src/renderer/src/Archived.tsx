import { useEffect, useState } from 'react'
import type { Session } from '../../shared/sessions'
import { timeAgo } from '../../shared/time'
import { useNow } from './Board'
import { labelFor } from '../../shared/labels'
import { useNotify } from './Notifications'

/** Windows counts clicks up to half a second apart as a double click. */
const RESTORE_DELAY = 600

/** The sessions the user took off the board, newest first. */
export function Archived({ sessions }: { sessions: Session[] }) {
  const now = useNow()
  const [search, setSearch] = useState('')
  const notify = useNotify()
  // The next row moves up at once, so the second click of a double click would restore that one too.
  const [waiting, setWaiting] = useState(false)
  const wanted = search.trim().toLowerCase()
  const found = sessions
    .filter((s) => `${s.name}\n${s.cwd}`.toLowerCase().includes(wanted))
    .sort((a, b) => (b.startedAt ?? 0) - (a.startedAt ?? 0))

  useEffect(() => {
    if (!waiting) return
    const timer = setTimeout(() => setWaiting(false), RESTORE_DELAY)
    return () => clearTimeout(timer)
  }, [waiting])

  const restore = async (session: Session) => {
    setWaiting(true)
    const result = session.id === null ? { ok: false as const, detail: 'It belongs to another terminal.' } : await window.agentManager.restoreSession(session.id)
    const id = `session:${session.id}`
    if (result.ok) {
      notify.dismiss(id)
      // The board, where it is now, cannot be seen from here. One id for all, because a second card would cover Restore.
      notify.show({ id: 'restored', tone: 'good', text: <>Restored <strong>{session.name}</strong></> })
    } else notify.show({ id, tone: 'problem', text: <>Could not restore <strong>{session.name}</strong>. {result.detail}</> })
  }

  return (
    <div className="scroll archived">
      {sessions.length > 0 && (
        <input type="search" aria-label="Search archived sessions" placeholder="Search by name or folder"
          value={search} onChange={(event) => setSearch(event.target.value)} />
      )}
      {found.length === 0 && <p>{sessions.length === 0 ? 'Nothing archived. Stop a session to archive it.' : 'No archived session matches.'}</p>}
      <ul>
        {found.map((session) => (
          <li key={session.sessionId}>
            <div>
              <span className="name">{session.name}</span>
              <span className="path">{session.cwd}</span>
              <span className="path">{labelFor(session)}{session.startedAt !== null && ` · started ${timeAgo(session.startedAt, now)}`}</span>
            </div>
            <button aria-label={`Restore ${session.name}`} disabled={waiting} onClick={() => void restore(session)}>Restore</button>
          </li>
        ))}
      </ul>
    </div>
  )
}
