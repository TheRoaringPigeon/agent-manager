import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { groupByFolder } from '../../shared/workspaces'
import type { Session, Snapshot } from '../../shared/sessions'
import { AlertSwitch } from './AlertSwitch'
import { AppearanceButton, AppearanceDialog } from './Appearance'
import { Archived } from './Archived'
import { Board, plural } from './Board'
import { NewSession, type FailedStart } from './NewSession'
import { SessionView } from './SessionView'
import { terminalId, viewKey } from '../../shared/viewKey'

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

/** Compares as the board does, because the folder dialog and Claude may write one path differently. */
const isSameFolder = (a: string, b: string) => groupByFolder([a, b].map((cwd) => ({ cwd }) as Session)).length === 1

function Sessions({ sessions, outOfDate }: { sessions: Session[]; outOfDate: boolean }) {
  // Remembered, so that reloading the page opens the same terminal again.
  const [openKey, setOpenKey] = useState(() => sessionStorage.getItem(OPEN))
  const [choosing, setChoosing] = useState(false)
  const [styling, setStyling] = useState(false)
  const [tab, setTab] = useState<'board' | 'archived'>('board')
  /** The session just archived, until the user does something else, and why Undo failed. */
  const [notice, setNotice] = useState<{ key: string; problem?: string } | null>(null)
  /** Separate from the notice, because it must stay until the user has seen it or a start in that folder works. */
  const [failedStart, setFailedStart] = useState<FailedStart | null>(null)
  const open = useCallback((key: string) => { sessionStorage.setItem(OPEN, key); setChoosing(false); setStyling(false); setNotice(null); setOpenKey(key) }, [])
  const close = useCallback(() => { sessionStorage.removeItem(OPEN); setOpenKey(null) }, [])
  // Null means that the user can see the board. "covered" is no session's key.
  const viewing = openKey ?? (choosing || styling || tab !== 'board' ? 'covered' : null)
  useEffect(() => window.agentManager.setViewing(viewing), [viewing])
  useEffect(() => window.agentManager.onOpenView(open), [open])
  const session = sessions.find((s) => viewKey(s) === openKey)
  // A conversation gets another key when it is resumed in a normal terminal, and again when that closes. Follow it.
  // The session id can change too while the key stays, as after /clear.
  const [shown, setShown] = useState<{ key: string; sessionId: string } | null>(null)
  if (session && openKey && (shown?.key !== openKey || shown.sessionId !== session.sessionId)) setShown({ key: openKey, sessionId: session.sessionId })
  const moved = !session && openKey && shown?.key === openKey ? sessions.find((s) => s.sessionId === shown.sessionId) : undefined
  const movedKey = moved && viewKey(moved)
  // Before the screen is drawn, or it would say for a moment that the session is gone.
  useLayoutEffect(() => { if (movedKey) open(movedKey) }, [movedKey, open])
  const newButton = <button className="primary" onClick={() => { setNotice(null); setChoosing(true) }}>New session</button>

  // Always present, because screen readers announce changes inside it.
  const startStatus = (
    <div role="status">{failedStart && <StartProblem {...failedStart} onDismiss={() => setFailedStart(null)} />}</div>
  )

  const onBoard = sessions.filter((s) => !s.archived)
  const archived = sessions.filter((s) => s.archived)
  const undoable = archived.find((s) => viewKey(s) === notice?.key)
  const show = (next: typeof tab) => { if (next !== tab) setNotice(null); setTab(next) }
  const onArchived = (key: string) => {
    setNotice({ key })
    // Another session may have been opened meanwhile.
    if (sessionStorage.getItem(OPEN) === key) close()
  }
  const onWorked = (cwd: string) => setFailedStart((now) => (now && isSameFolder(now.cwd, cwd) ? null : now))
  const undo = async (key: string) => {
    const result = await window.agentManager.restoreSession(key)
    setNotice((now) => (now?.key !== key ? now : result.ok ? null : { key, problem: result.detail }))
  }

  return (
    <>
      {sessions.length === 0 ? <Message title="No Claude sessions yet" action={<>{newButton}{startStatus}</>} /> : (
        <main className="board">
          <header>
            <h1>Agents</h1>
            <nav>
              <button aria-current={tab === 'board' ? 'page' : undefined} onClick={() => show('board')}>Board</button>
              <button aria-current={tab === 'archived' ? 'page' : undefined} onClick={() => show('archived')}>
                Archived <span className="count">{archived.length}</span>
              </button>
            </nav>
            {tab === 'board' && <span>{plural(onBoard.length, 'session')} · {plural(groupByFolder(onBoard).length, 'folder')}</span>}
            <AlertSwitch />
            <AppearanceButton onClick={() => { setNotice(null); setStyling(true) }} />
            {newButton}
          </header>
          {startStatus}
          {/* Always present, for the same reason. */}
          <div role="status">
            {undoable && notice && (
              <Notice key={notice.key} name={undoable.name} problem={notice.problem}
                onUndo={() => void undo(notice.key)} onDismiss={() => setNotice(null)} />
            )}
          </div>
          {tab === 'board' ? <Board sessions={onBoard} onOpen={open} /> : <Archived sessions={archived} />}
        </main>
      )}
      {choosing && <NewSession sessions={sessions} onStarted={open} onWorked={onWorked} onFailedLater={setFailedStart}
        onClose={() => setChoosing(false)} />}
      {styling && <AppearanceDialog onClose={() => setStyling(false)} />}
      {openKey && <SessionView key={openKey} id={terminalId(openKey)} session={session} outOfDate={outOfDate}
        onArchived={() => onArchived(openKey)} onClose={close} />}
    </>
  )
}

function Notice({ name, problem, onUndo, onDismiss }: { name: string; problem?: string; onUndo: () => void; onDismiss: () => void }) {
  // The card that had focus is gone. This puts Undo next in line without a held key being able to press it.
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => ref.current!.focus(), [])
  return (
    <div className="notice" ref={ref} tabIndex={-1}>
      <span>Archived <strong>{name}</strong></span>
      {problem && <span className="problem">Could not restore it. {problem}</span>}
      <button onClick={onUndo}>Undo</button>
      <button onClick={onDismiss}>Dismiss</button>
    </div>
  )
}

/** Unlike Notice it does not take focus, because the user may be typing in a terminal when it appears. */
function StartProblem({ cwd, detail, untrusted, onDismiss }: FailedStart & { onDismiss: () => void }) {
  return (
    <div className="notice">
      {/* The inner element wraps, because a notice cuts its first child off after one line. */}
      <div>
        <div className="problem">
          No session was started in <strong>{cwd}</strong>.{' '}
          {untrusted ? 'Claude does not trust this folder yet. To review it, choose the folder again in New session.' : detail}
        </div>
      </div>
      <button onClick={onDismiss}>Dismiss</button>
    </div>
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
