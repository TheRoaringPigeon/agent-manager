import { useEffect, useState } from 'react'
import type { Ide } from '../../shared/sessions'
import { folderKey } from '../../shared/workspaces'
import { useNotify } from './Notifications'

const CHOICE = 'ide'

/** The installed IDEs, and the one that folders open in. It is undefined if none is installed. */
export function useIdes() {
  const [ides, setIdes] = useState<Ide[]>([])
  const [choice, setChoice] = useState(() => localStorage.getItem(CHOICE))
  useEffect(() => { void window.agentManager.listIdes().then(setIdes) }, [])
  // The remembered one may have been removed since.
  const ide = ides.find((i) => i.id === choice) ?? ides[0]
  const choose = (id: string) => { localStorage.setItem(CHOICE, id); setChoice(id) }
  return { ides, ide, choose }
}

/** Opens a session's folder in an IDE. Shows nothing if none is installed. */
export function OpenInIde({ cwd }: { cwd: string }) {
  const notify = useNotify()
  const { ides, ide, choose } = useIdes()
  if (!ide) return null

  const open = async () => {
    const result = await window.agentManager.openInIde(ide.id, cwd)
    const id = `ide:${folderKey(cwd)}`
    // It can take seconds to appear.
    if (result.ok) notify.show({ id, tone: 'good', text: `Opening in ${ide.name}…` })
    // Names the folder, because the user may have moved on.
    else notify.show({ id, tone: 'problem', text: <>Could not open <strong>{cwd}</strong> in {ide.name}. {result.detail}</> })
  }
  return (
    <span className="ide">
      <button onClick={() => void open()}><span className="open-words">Open in </span>{ide.name}</button>
      {ides.length > 1 && (
        // Only an arrow, because the button already names the choice.
        <span className="ide-choice">
          <select
            aria-label="IDE to open folders in" value={ide.id}
            onChange={({ target }) => choose(target.value)}
          >
            {ides.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
          <svg aria-hidden="true" viewBox="0 0 18 18"><path d="M5 7.5l4 4 4-4" /></svg>
        </span>
      )}
    </span>
  )
}
