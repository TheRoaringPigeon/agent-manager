import { useEffect, useState } from 'react'
import type { Session, Snapshot } from '../../shared/sessions'
import { Board } from './Board'

type Failure = Extract<Snapshot, { ok: false }>

interface View {
  /** From the last read that worked. Null until one does. */
  sessions: Session[] | null
  /** Why the latest read failed. Null if it worked. */
  failure: Failure | null
}

const NOTHING_YET: View = { sessions: null, failure: null }

/** A failed read keeps the sessions we already have. */
const withSnapshot = (view: View, snapshot: Snapshot): View =>
  snapshot.ok ? { sessions: snapshot.sessions, failure: null } : { ...view, failure: snapshot }

function useView(): View {
  const [view, setView] = useState(NOTHING_YET)
  useEffect(() => {
    const unsubscribe = window.agentManager.onSnapshot((snapshot) => setView((current) => withSnapshot(current, snapshot)))
    // An update that arrives while we ask is newer than the answer, so it wins.
    void window.agentManager.getSnapshot().then((first) =>
      setView((current) => (first && current === NOTHING_YET ? withSnapshot(current, first) : current)))
    return unsubscribe
  }, [])
  return view
}

export function App() {
  const { sessions, failure } = useView()
  // The alert is always present, because screen readers announce changes inside it. It also
  // keeps the board in the same place in the tree, so a warning does not reset its scrolling.
  return (
    <div className="app">
      <div role="alert">{sessions && failure && <Warning {...explain(failure)} />}</div>
      {sessions ? <Sessions sessions={sessions} />
        : failure ? <Message {...explain(failure)} />
        : <Message title="Looking for sessions…" />}
    </div>
  )
}

function Sessions({ sessions }: { sessions: Session[] }) {
  return sessions.length > 0
    ? <Board sessions={sessions} />
    : <Message title="No Claude sessions yet" body="Start one in a terminal with claude, and it will appear here." />
}

interface MessageText {
  title: string
  body?: string
  detail?: string
}

function explain({ error, detail }: Failure): MessageText {
  switch (error) {
    case 'claude-not-found':
      return { title: 'Claude Code was not found', body: 'Install Claude Code, or add its folder to your PATH, then restart agent-manager.' }
    case 'claude-shim-only':
      return { title: 'This Claude Code install is not supported', body: 'agent-manager needs claude.exe from the native installer. Only this script was found:', detail }
    case 'list-failed':
      return { title: 'Could not read your sessions', body: 'Trying again every few seconds.', detail }
  }
}

function Warning({ title, body, detail }: MessageText) {
  return (
    <div className="warning tone-attention">
      <strong>{title}. What you see below may be out of date.</strong>
      {body && <p>{body}</p>}
      {detail && <pre>{detail}</pre>}
    </div>
  )
}

function Message({ title, body, detail }: MessageText) {
  return (
    <main className="message">
      <h1>{title}</h1>
      {body && <p>{body}</p>}
      {detail && <pre>{detail}</pre>}
    </main>
  )
}
