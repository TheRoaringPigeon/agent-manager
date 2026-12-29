import { useEffect, useState } from 'react'
import { columnFor, visibleColumns, type Column } from '../../shared/columns'
import type { Session, SessionState } from '../../shared/sessions'
import { timeAgo } from '../../shared/time'
import { groupByFolder } from '../../shared/workspaces'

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

function labelFor({ state, waitingFor }: Session): string {
  if (state === 'blocked' && waitingFor) return WAITING_LABELS.get(waitingFor) ?? waitingFor
  return STATE_LABELS[state]
}

function useNow(): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function Board({ sessions }: { sessions: Session[] }) {
  const now = useNow()
  const columns = visibleColumns(sessions.map((s) => s.state))
  const workspaces = groupByFolder(sessions)
  const inColumn = (list: Session[], column: Column) => list.filter((s) => columnFor(s.state).id === column.id)

  return (
    <main className="board">
      <header>
        <h1>Agents</h1>
        <span>{plural(sessions.length, 'session')} · {plural(workspaces.length, 'folder')}</span>
      </header>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              <th scope="col" className="folder">Folder</th>
              {columns.map((column) => (
                <th scope="col" key={column.id} className={`tone-${column.tone}`} data-column={column.id}>
                  <span className="dot" />{column.title} <span className="count">{inColumn(sessions, column).length}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {workspaces.map((workspace) => (
              <tr key={workspace.key}>
                <th scope="row" className="folder" title={workspace.path}>
                  <span className="name">{workspace.name}</span>
                  <span className="path">{workspace.path}</span>
                </th>
                {columns.map((column) => (
                  <td key={column.id} className={`tone-${column.tone}`} data-column={column.id}>
                    {inColumn(workspace.sessions, column).map((session) => (
                      <Card key={session.sessionId} session={session} now={now} />
                    ))}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  )
}

function Card({ session, now }: { session: Session; now: number }) {
  return (
    <article className={`card state-${session.state}`} title={session.name}>
      <h2>{session.name}</h2>
      <p>
        <span className="label">{labelFor(session)}</span>
        {session.startedAt !== null && <span>started {timeAgo(session.startedAt, now)}</span>}
      </p>
      {session.id === null && <p className="note">Open in another terminal</p>}
    </article>
  )
}
