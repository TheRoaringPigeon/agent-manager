import { useEffect, useRef, useState } from 'react'
import { columnFor } from '../../shared/columns'
import type { Session } from '../../shared/sessions'
import { labelFor, modelName } from '../../shared/labels'
import { Modal, nothingHasFocus } from './Modal'
import { NotificationArea, useNotify } from './Notifications'
import { OpenInIde } from './OpenInIde'
import { OpenInRepository } from './OpenInRepository'
import { SubagentList, SubagentView } from './Subagents'
import { TerminalPane } from './TerminalPane'

/**
 * Stop and Archive take each other's place. This is so that the second click of a double click on Stop cannot archive,
 * and a click meant for Archive cannot stop. Windows counts clicks up to half a second apart.
 */
const SWAP_DELAY = 1_000

/** Narrower than this, a list beside the terminal would leave it fewer than about 80 columns. */
const NARROW = matchMedia('(max-width: 979px)')
const LIST_HIDDEN = 'subagents-hidden'

/** One session, open over the board. `session` is missing until a new one is first listed, or once it is gone. */
export function SessionView({ id, session, outOfDate, onArchived, onClose }: {
  /** Null if the session belongs to another terminal. Then only its subagents can be watched. */
  id: string | null
  session: Session | undefined
  /** True while the session list cannot be read. */
  outOfDate: boolean
  /** Gets the session's name. */
  onArchived: (name: string) => void
  onClose: () => void
}) {
  // Known before the list says so, which may be a while if it cannot be read.
  const [stopped, setStopped] = useState(false)
  // The last name the list gave it. Undefined until it is first listed.
  const [listedName, setListedName] = useState(session?.name)
  if (session && session.name !== listedName) setListedName(session.name)
  // It was listed and now is not, as after "claude rm". While reads fail the last good list stays, so that is not it.
  const gone = id !== null && !session && listedName !== undefined
  const live = !stopped && !gone && (session?.live ?? true)
  // Or it never got a message, which looks the same. Resuming is still possible, but may surprise.
  const deleted = session?.hasConversation === false
  // Opening the terminal of a session that is not running resumes it, so that waits for the button. 0 means not opened.
  const [attempt, setAttempt] = useState(live ? 1 : 0)
  const [ended, setEnded] = useState(!live)
  /** Why the terminal could not be opened. Shown in place, because it lasts as long as the terminal is missing. */
  const [problem, setProblem] = useState<string>()
  const notify = useNotify()
  const [stopping, setStopping] = useState(false)
  // False for a moment after Stop and Archive change places, but not when the session is opened.
  const [settled, setSettled] = useState(true)
  const [shownLive, setShownLive] = useState(live)
  if (live !== shownLive) {
    // Not in an effect, because the new button would first be enabled for a moment.
    setShownLive(live)
    setSettled(false)
  }
  const [archiving, setArchiving] = useState(false)
  /** Stop or Archive, whichever is shown. */
  const stopOrArchive = useRef<HTMLButtonElement>(null)
  const [subagentId, setSubagentId] = useState<string | null>(null)
  const subagents = session?.subagents ?? []
  const subagent = subagents.find((s) => s.id === subagentId)
  const watching = subagent !== undefined
  const main = useRef<HTMLDivElement>(null)
  const [narrow, setNarrow] = useState(NARROW.matches)
  // Beside the terminal, the list stays as the user left it. Over the terminal, it is only opened for a moment.
  const [listHidden, setListHidden] = useState(() => localStorage.getItem(LIST_HIDDEN) !== null)
  const [listOver, setListOver] = useState(false)
  const listToggle = useRef<HTMLButtonElement>(null)
  const listShown = subagents.length > 0 && (narrow ? listOver : !listHidden)
  const covering = narrow && listShown

  useEffect(() => {
    const onChange = () => {
      setNarrow(NARROW.matches)
      setListOver(false)
    }
    NARROW.addEventListener('change', onChange)
    return () => NARROW.removeEventListener('change', onChange)
  }, [])

  // Once the list agrees, it is followed again, because the session may be resumed from somewhere else.
  const listedAsEnded = gone || session?.live === false
  useEffect(() => {
    if (stopped && listedAsEnded) setStopped(false)
  }, [stopped, listedAsEnded])

  useEffect(() => {
    if (settled) return
    const timer = setTimeout(() => setSettled(true), SWAP_DELAY)
    return () => clearTimeout(timer)
  }, [live, settled])

  useEffect(() => {
    if (watching) return
    const find = (selector: string) => main.current!.querySelector<HTMLElement>(selector)
    // An ended terminal is still there, but only the button is of use then.
    const target = find('.primary') ?? find('.xterm-helper-textarea')
    target?.focus()
  }, [watching])

  useEffect(() => {
    // Only if nothing has focus, as after pressing Stop, and no subagent's output is being read.
    // Someone still typing as the terminal ends must not press the button.
    if (ended && !watching && nothingHasFocus()) main.current!.querySelector<HTMLElement>('.primary')?.focus()
    // Also when `live` or `gone` changes, because the button may change or come back after the terminal has ended.
  }, [ended, live, gone, watching])

  const busy = stopping || archiving
  useEffect(() => {
    // The button loses focus while it is disabled, so it gets it back if that failed. If it worked or the session runs
    // after all, the other button is there instead, still disabled, and cannot take focus.
    if (!busy && nothingHasFocus()) stopOrArchive.current?.focus()
  }, [busy])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'w') {
        event.preventDefault()
        onClose()
      } else if (event.repeat && event.key === 'Enter' && event.target instanceof HTMLButtonElement) {
        // Holding Enter on Stop would go on to press Resume, which gets focus next.
        event.preventDefault()
      } else if (covering && event.key === 'Escape') {
        event.preventDefault()
        setListOver(false)
        listToggle.current!.focus()
      } else if (watching && event.key === 'Escape') {
        // Goes back to the session instead of closing it, wherever focus is.
        event.preventDefault()
        setSubagentId(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, watching, covering])

  const name = session?.name ?? (id === null ? 'Session ended' : listedName ?? 'New session')
  /** What went wrong last with the session itself. */
  const about = `session:${id}`
  const connect = () => {
    notify.dismiss(about)
    setProblem(undefined)
    setEnded(false)
    setStopped(false)
    setAttempt((n) => n + 1)
  }
  const toggleList = () => {
    if (narrow) return setListOver(!listOver)
    if (listHidden) localStorage.removeItem(LIST_HIDDEN)
    else localStorage.setItem(LIST_HIDDEN, 'true')
    setListHidden(!listHidden)
  }
  const stop = async () => {
    if (id === null) return
    setStopping(true)
    const result = await window.agentManager.stopSession(id)
    setStopping(false)
    setStopped(result.ok)
    if (result.ok) notify.dismiss(about)
    else notify.show({ id: about, tone: 'problem', text: <>Could not stop <strong>{name}</strong>. {result.detail}</> })
  }
  const archive = async () => {
    if (id === null) return
    setArchiving(true)
    const result = await window.agentManager.archiveSession(id)
    setArchiving(false)
    if (result.ok) {
      notify.dismiss(about)
      onArchived(name)
    } else {
      notify.show({ id: about, tone: 'problem', text: <>Could not archive <strong>{name}</strong>. {result.detail}</> })
      // It may have been resumed elsewhere before the list ever showed it as ended. Then Stop is needed again.
      if (result.running) setStopped(false)
    }
  }

  return (
    <Modal className="session" label={name} onClose={onClose}>
      <header>
        {session && <span className={`chip tone-${columnFor(session.state).tone}`}><span className="dot" />{labelFor(session)}</span>}
        {/* Always present, because screen readers announce changes inside it. The board's warning is covered by this
            dialog, and is too tall to repeat here without resizing the terminal. */}
        <span className="out-of-date" role="status">{outOfDate ? 'Status may be out of date'
          // Once the terminal has ended, the footer says it.
          : gone && !ended && 'No longer listed by Claude'}</span>
        <h2 title={name}>{name}</h2>
        {subagents.length > 0 && (
          <button ref={listToggle} onClick={toggleList}>{listShown ? 'Hide subagents' : `Subagents ${subagents.length}`}</button>
        )}
        {/* The keys make these separate buttons, so focus does not pass from one to the other. While its terminal is open
            the session is either ending or resuming, and Archive only holds the place. */}
        {id !== null && !gone && (live
          ? <button key="stop" ref={stopOrArchive} className="stop" onClick={() => void stop()} disabled={!settled || stopping}>{stopping ? 'Stopping…' : 'Stop session'}</button>
          : <button key="archive" ref={stopOrArchive} className="stop" onClick={() => void archive()} disabled={!settled || !ended || archiving}>Archive</button>)}
        <button onClick={onClose} title="Close (Ctrl+Shift+W). The session keeps running.">Close</button>
      </header>
      {/* Always present and equally tall, so that the terminal keeps its size when the session is no longer listed. */}
      <div className="strip">
        {session && <>
          <dl>
            {session.branch && <Detail label="Branch" value={session.branch} />}
            {session.model && <Detail label="Model" value={modelName(session.model)} title={session.model} />}
            <Detail label="Folder" value={session.cwd} />
          </dl>
          <span className="open-in">
            {/* First, because it is found a little later and would move the other. */}
            <OpenInRepository session={session} />
            <OpenInIde cwd={session.cwd} />
          </span>
        </>}
      </div>
      <NotificationArea />
      {problem && <p className="problem" role="alert">{problem}</p>}
      <div className="columns">
        {/* Focus can also get here by key, or go to Resume. The terminal keeps Escape, so that would not close the list. */}
        <div className="main" ref={main} onPointerDown={() => setListOver(false)} onFocus={() => setListOver(false)}>
          {/* The terminal stays open and keeps its size behind a subagent's output. */}
          <div className="terminal-area" inert={watching}>
            {id === null && <p className="elsewhere">{session
              ? 'This session is open in another terminal, so here you can only watch its subagents.'
              : 'This session has ended in its own terminal.'}</p>}
            {id !== null && attempt > 0 && <TerminalPane
              key={attempt} id={id} open={(size) => window.agentManager.openTerminal(id, size)}
              onEnd={(detail) => {
                setEnded(true)
                setProblem(detail)
                // Such as that it could not be stopped.
                notify.dismiss(about)
              }}
            />}
          </div>
          {subagent && session && (
            <SubagentView key={subagent.id} sessionId={session.sessionId} subagent={subagent} onClose={() => setSubagentId(null)} />
          )}
          {/* Always present, because screen readers announce changes inside the status. It takes no space while empty. */}
          {id !== null && (
            <footer>
              <span role="status">{ended && (gone ? 'Claude no longer lists this session, so it cannot be resumed here.'
                : live ? 'The terminal closed.'
                : deleted ? 'Claude has no saved conversation for this session. Starting it again may run its first prompt again.'
                : 'This session is not running. Its conversation is kept.')}</span>
              {/* Claude can only attach to a session it lists. */}
              {ended && !gone && <button className="primary" disabled={archiving} onClick={connect}>{live ? 'Reconnect' : deleted ? 'Start again' : 'Resume'}</button>}
            </footer>
          )}
        </div>
        {listShown && <SubagentList
          subagents={subagents} openId={subagentId} over={covering}
          onOpen={(id) => { setSubagentId(id); setListOver(false) }}
        />}
      </div>
    </Modal>
  )
}

/** The title is for reading a value that is cut off. */
function Detail({ label, value, title = value }: { label: string; value: string; title?: string }) {
  return <div className={`detail-${label.toLowerCase()}`}><dt>{label}</dt><dd title={title}>{value}</dd></div>
}
