import { useEffect, useState } from 'react'
import type { Ide } from '../../shared/sessions'

const CHOICE = 'ide'

/** Opens a session's folder in an IDE. Shows nothing if none is installed. */
export function OpenInIde({ cwd, onProblem }: { cwd: string; onProblem: (problem: string | undefined) => void }) {
  const [ides, setIdes] = useState<Ide[]>([])
  const [choice, setChoice] = useState(() => localStorage.getItem(CHOICE))
  useEffect(() => { void window.agentManager.listIdes().then(setIdes) }, [])

  // The remembered one may have been removed since.
  const ide = ides.find((i) => i.id === choice) ?? ides[0]
  if (!ide) return null

  const open = async () => {
    const result = await window.agentManager.openInIde(ide.id, cwd)
    onProblem(result.ok ? undefined : `Could not open ${ide.name}. ${result.detail}`)
  }
  return (
    <span className="ide">
      <button onClick={() => void open()}>Open in {ide.name}</button>
      {ides.length > 1 && (
        // Only an arrow, because the button already names the choice.
        <span className="ide-choice">
          <select
            aria-label="IDE to open folders in" value={ide.id}
            onChange={({ target }) => { localStorage.setItem(CHOICE, target.value); setChoice(target.value) }}
          >
            {ides.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
          <svg aria-hidden="true" viewBox="0 0 18 18"><path d="M5 7.5l4 4 4-4" /></svg>
        </span>
      )}
    </span>
  )
}
