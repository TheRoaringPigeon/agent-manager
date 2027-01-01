import { useEffect, useRef, useState } from 'react'
import { TRUST_TERMINAL, type Session } from '../../shared/sessions'
import { folderKey, groupByFolder } from '../../shared/workspaces'
import { Modal, nothingHasFocus } from './Modal'
import { NotificationArea, useNotify } from './Notifications'
import { TerminalPane } from './TerminalPane'

/** One per folder, because a start in another folder says nothing about this one. */
const about = (cwd: string) => `start:${folderKey(cwd)}`

export function NewSession({ sessions, onStarted, onClose }: {
  sessions: Session[]
  onStarted: (id: string) => void
  onClose: () => void
}) {
  const [starting, setStarting] = useState(false)
  const notify = useNotify()
  /** Names the folder, because the user may have moved on. */
  const explain = (cwd: string, reason: string) =>
    notify.show({ id: about(cwd), tone: 'problem', text: <>No session was started in <strong>{cwd}</strong>. {reason}</> })
  /** A folder Claude does not trust yet, and whether its trust prompt is open. */
  const [untrusted, setUntrusted] = useState<{ cwd: string; asking: boolean }>()
  const cancelled = useRef(false)
  /** Also true if something else closed the dialog, such as clicking a notification. */
  const gone = useRef(false)
  /** The folder whose trust prompt is open. A ref, because it must be cleared before anything else can happen. */
  const asking = useRef<string>(null)
  const latestStart = useRef<(cwd: string) => Promise<void>>(null)
  useEffect(() => {
    gone.current = false
    return () => {
      gone.current = true
      // The user may just have said yes, and the prompt closes with the dialog. So start now, or say why that fails.
      if (asking.current && !cancelled.current) void latestStart.current!(asking.current)
    }
  }, [])
  /** What had focus before a start, which disables most buttons. */
  const pressed = useRef<Element>(null)
  useEffect(() => {
    if (!starting && nothingHasFocus() && pressed.current instanceof HTMLElement) pressed.current.focus()
  }, [starting])
  const cancel = () => {
    cancelled.current = true
    onClose()
  }

  const start = async (cwd: string | null, asked = false) => {
    if (!cwd) return
    asking.current = null
    pressed.current = document.activeElement
    setUntrusted(undefined)
    setStarting(true)
    // What went wrong last time is not true of this start.
    notify.dismiss(about(cwd))
    const result = await window.agentManager.startSession(cwd)
    if (cancelled.current) {
      // Starting cannot be interrupted, so the unwanted session is stopped once it exists.
      if (result.ok) void window.agentManager.stopSession(result.id)
      return
    }
    if (gone.current) {
      // The user is looking at something else by now, and cannot be asked to trust the folder there.
      if (!result.ok) explain(cwd, result.untrusted ? 'Claude does not trust this folder yet. To review it, choose the folder again in New session.' : result.detail)
      return
    }
    setStarting(false)
    if (result.ok) onStarted(result.id)
    else if (!result.untrusted) explain(cwd, result.detail)
    else {
      setUntrusted({ cwd, asking: false })
      if (asked) explain(cwd, 'The folder is still not trusted.')
    }
  }

  useEffect(() => { latestStart.current = start })

  const ask = (cwd: string) => {
    asking.current = cwd
    setUntrusted({ cwd, asking: true })
  }

  if (untrusted?.asking) {
    const { cwd } = untrusted
    return (
      // The key gives this step its own dialog, so that focus starts in the terminal.
      <Modal key="trust" className="new-session trust" label="Trust this folder?" onClose={cancel}>
        <h2>Trust this folder?</h2>
        <p>This is Claude's own question. Answer it below, and the session starts if you say yes.</p>
        <TerminalPane
          id={TRUST_TERMINAL} open={(size) => window.agentManager.openTrustPrompt(cwd, size)}
          onEnd={(detail) => {
            if (detail === undefined) return void start(cwd, true)
            asking.current = null
            setUntrusted(undefined)
            explain(cwd, detail)
          }}
        />
        <NotificationArea corner />
        <div className="actions"><span /><button onClick={cancel}>Cancel</button></div>
      </Modal>
    )
  }

  return (
    <Modal className="new-session" label="New session" onClose={cancel}>
      <h2>New session</h2>
      <p>{starting ? 'Starting…' : 'Which folder should Claude work in?'}</p>
      <NotificationArea corner />
      {untrusted && (
        <div className="untrusted" role="alert">
          <strong>Claude does not trust this folder yet</strong>
          <span className="path">{untrusted.cwd}</span>
          <p>Once trusted, files in it can run commands on your computer without asking. Only trust folders whose contents you know.</p>
          <button className="primary" autoFocus onClick={() => ask(untrusted.cwd)}>Review and trust…</button>
        </div>
      )}
      <ul>
        {groupByFolder(sessions).map((folder) => (
          <li key={folder.key}>
            {/* The path as Claude reported it, which is how the main process knows it. */}
            <button disabled={starting} onClick={() => void start(folder.sessions[0]!.cwd)}>
              <span className="name">{folder.name}</span>
              <span className="path">{folder.path}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="actions">
        <button disabled={starting} onClick={() => void window.agentManager.chooseFolder().then(start)}>Choose another folder…</button>
        <button onClick={cancel}>Cancel</button>
      </div>
    </Modal>
  )
}
