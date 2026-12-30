import { useEffect, useRef, useState } from 'react'
import type { Session } from '../../shared/sessions'
import { groupByFolder } from '../../shared/workspaces'
import { Modal } from './Modal'

export function NewSession({ sessions, onStarted, onClose }: {
  sessions: Session[]
  onStarted: (id: string) => void
  onClose: () => void
}) {
  const [starting, setStarting] = useState(false)
  const [problem, setProblem] = useState<string>()
  const cancelled = useRef(false)
  useEffect(() => {
    cancelled.current = false
    return () => { cancelled.current = true }
  }, [])

  const start = async (cwd: string | null) => {
    if (!cwd) return
    setStarting(true)
    setProblem(undefined)
    const result = await window.agentManager.startSession(cwd)
    if (cancelled.current) {
      // Starting cannot be interrupted, so the unwanted session is stopped once it exists.
      if (result.ok) void window.agentManager.stopSession(result.id)
      return
    }
    setStarting(false)
    if (result.ok) onStarted(result.id)
    else setProblem(result.detail)
  }

  return (
    <Modal className="new-session" label="New session" onClose={onClose}>
      <h2>New session</h2>
      <p>{starting ? 'Starting…' : 'Which folder should Claude work in?'}</p>
      {problem && <p className="problem" role="alert">{problem}</p>}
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
        <button onClick={onClose}>Cancel</button>
      </div>
    </Modal>
  )
}
