import { useEffect, useState } from 'react'
import type { Session } from '../../shared/sessions'
import { useNotify } from './Notifications'

/** Opens a session's branch on the site that hosts its repository. Shows nothing if there is none on a known site. */
export function OpenInRepository({ session: { sessionId, cwd, branch } }: { session: Session }) {
  const notify = useNotify()
  const [site, setSite] = useState<string | null>(null)
  useEffect(() => {
    let current = true
    void window.agentManager.findRepository(sessionId).then((found) => { if (current) setSite(found) })
    return () => { current = false }
    // The branch can decide which remote it is.
  }, [sessionId, cwd, branch])
  if (!site) return null

  const open = async () => {
    const result = await window.agentManager.openRepository(sessionId)
    const id = `repository:${sessionId}`
    if (!result.ok) notify.show({ id, tone: 'problem', text: <>Could not open <strong>{cwd}</strong> in {site}. {result.detail}</> })
    else if (branch && !result.showsBranch) notify.show({ id, tone: 'good', text: 'Branch not found, so opening the front page…' })
    else notify.show({ id, tone: 'good', text: `Opening in ${site}…` })
  }
  return <button className="repository" onClick={() => void open()}><span className="open-words">Open in </span>{site}</button>
}
