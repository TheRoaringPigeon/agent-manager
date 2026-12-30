import { useEffect, useState } from 'react'
import { columnFor, visibleColumns, type Column } from '../../shared/columns'
import type { Session } from '../../shared/sessions'
import { timeAgo } from '../../shared/time'
import { groupByFolder } from '../../shared/workspaces'
import { labelFor } from './labels'
import { viewKey } from './viewKey'

function useNow(): number {
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(timer)
  }, [])
  return now
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function Board({ sessions, onOpen, onNew }: { sessions: Session[]; onOpen: (key: string) => void; onNew: () => void }) {
  const now = useNow()
  const columns = visibleColumns(sessions.map((s) => s.state))
  const workspaces = groupByFolder(sessions)
  const inColumn = (list: Session[], column: Column) => list.filter((s) => columnFor(s.state).id === column.id)

  return (
    <main className="board">
      <header>
        <h1>Agents</h1>
        <span>{plural(sessions.length, 'session')} · {plural(workspaces.length, 'folder')}</span>
        <button className="primary" onClick={onNew}>New session</button>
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
                      <Card key={session.sessionId} session={session} now={now} onOpen={onOpen} />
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

function Card({ session, now, onOpen }: { session: Session; now: number; onOpen: (key: string) => void }) {
  const working = session.subagents.filter((s) => s.state === 'working').length
  return (
    <article className={`card state-${session.state}`} title={session.name}>
      <h2><button onClick={() => onOpen(viewKey(session))}>{session.name}</button></h2>
      <p>
        <span className="label">{labelFor(session)}</span>
        {session.startedAt !== null && <span>started {timeAgo(session.startedAt, now)}</span>}
      </p>
      {working > 0 && <p className="note">{plural(working, 'subagent')} working</p>}
      {session.id === null && <p className="note">Open in another terminal</p>}
    </article>
  )
}
