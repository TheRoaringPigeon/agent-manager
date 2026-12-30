import { useEffect, useState } from 'react'
import { columnFor } from '../../shared/columns'
import type { Session } from '../../shared/sessions'
import { labelFor } from './labels'
import { Modal } from './Modal'
import { TerminalPane } from './TerminalPane'

/** One session, open over the board. `session` is missing until a new one is first listed. */
export function SessionView({ id, session, outOfDate, onClose }: {
  id: string
  session: Session | undefined
  /** True while the session list cannot be read. */
  outOfDate: boolean
  onClose: () => void
}) {
  // Known before the list says so, which may be a while if it cannot be read.
  const [stopped, setStopped] = useState(false)
  const live = !stopped && (session?.live ?? true)
  // Opening the terminal of a session that is not running resumes it, so that waits for the button. 0 means not opened.
  const [attempt, setAttempt] = useState(live ? 1 : 0)
  const [ended, setEnded] = useState(!live)
  const [problem, setProblem] = useState<string>()
  const [stopping, setStopping] = useState(false)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey && event.shiftKey && event.key.toLowerCase() === 'w') {
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const connect = () => {
    setProblem(undefined)
    setEnded(false)
    setStopped(false)
    setAttempt((n) => n + 1)
  }
  const stop = async () => {
    setStopping(true)
    const result = await window.agentManager.stopSession(id)
    setStopping(false)
    setStopped(result.ok)
    setProblem(result.ok ? undefined : `Could not stop the session. ${result.detail}`)
  }

  return (
    <Modal className="session" label={session?.name ?? 'New session'} onClose={onClose}>
      <header>
        {session && <span className={`chip tone-${columnFor(session.state).tone}`}><span className="dot" />{labelFor(session)}</span>}
        {/* Always present, because screen readers announce changes inside it. The board's warning is covered by this
            dialog, and is too tall to repeat here without resizing the terminal. */}
        <span className="out-of-date" role="status">{outOfDate && 'Status may be out of date'}</span>
        <h2>{session?.name ?? 'New session'}</h2>
        <span className="path">{session?.cwd}</span>
        {live && <button onClick={() => void stop()} disabled={stopping}>{stopping ? 'Stopping…' : 'Stop session'}</button>}
        <button onClick={onClose} title="Close (Ctrl+Shift+W). The session keeps running.">Close</button>
      </header>
      {problem && <p className="problem" role="alert">{problem}</p>}
      {attempt > 0 && <TerminalPane key={attempt} id={id} onEnd={(detail) => { setEnded(true); setProblem(detail) }} />}
      {ended && (
        <footer>
          <span>{live ? 'The terminal closed.' : 'This session is not running. Its conversation is kept.'}</span>
          <button className="primary" autoFocus onClick={connect}>{live ? 'Reconnect' : 'Resume'}</button>
        </footer>
      )}
    </Modal>
  )
}
