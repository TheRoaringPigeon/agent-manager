import { useCallback, useEffect, useState, type ReactNode } from 'react'
import type { Session, Snapshot } from '../../shared/sessions'
import { Board } from './Board'
import { NewSession } from './NewSession'
import { SessionView } from './SessionView'
import { terminalId, viewKey } from './viewKey'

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
      {sessions ? <Sessions sessions={sessions} outOfDate={failure !== null} />
        : failure ? <Message {...explain(failure)} />
        : <Message title="Looking for sessions…" />}
    </div>
  )
}

const OPEN = 'open-session'

function Sessions({ sessions, outOfDate }: { sessions: Session[]; outOfDate: boolean }) {
  // Remembered, so that reloading the page opens the same terminal again.
  const [openKey, setOpenKey] = useState(() => sessionStorage.getItem(OPEN))
  const [choosing, setChoosing] = useState(false)
  const open = useCallback((key: string) => { sessionStorage.setItem(OPEN, key); setChoosing(false); setOpenKey(key) }, [])
  const close = useCallback(() => { sessionStorage.removeItem(OPEN); setOpenKey(null) }, [])
  const session = sessions.find((s) => viewKey(s) === openKey)
  const startNew = () => setChoosing(true)
  return (
    <>
      {sessions.length > 0
        ? <Board sessions={sessions} onOpen={open} onNew={startNew} />
        : <Message title="No Claude sessions yet" action={<button className="primary" onClick={startNew}>New session</button>} />}
      {choosing && <NewSession sessions={sessions} onStarted={open} onClose={() => setChoosing(false)} />}
      {openKey && <SessionView key={openKey} id={terminalId(openKey)} session={session} outOfDate={outOfDate} onClose={close} />}
    </>
  )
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

function Message({ title, body, detail, action }: MessageText & { action?: ReactNode }) {
  return (
    <main className="message">
      <h1>{title}</h1>
      {body && <p>{body}</p>}
      {detail && <pre>{detail}</pre>}
      {action}
    </main>
  )
}
