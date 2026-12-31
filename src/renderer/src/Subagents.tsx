import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { nested, type Subagent, type SubagentEntry, type SubagentOutput } from '../../shared/subagents'

const STATES: Record<Subagent['state'], { label: string; tone: string }> = {
  working: { label: 'Working', tone: 'running' },
  finished: { label: 'Finished', tone: 'done' },
  stopped: { label: 'Stopped early', tone: 'neutral' }
}

const REFRESH = 2_000

export function SubagentList({ subagents, openId, over, onOpen }: {
  subagents: Subagent[]
  openId: string | null
  /** True to cover part of the terminal instead of taking space beside it. */
  over: boolean
  onOpen: (id: string) => void
}) {
  const list = useRef<HTMLUListElement>(null)
  // Tab cannot get here from the terminal, which keeps that key.
  useEffect(() => { if (over) list.current!.querySelector('button')?.focus() }, [over])

  return (
    <aside className={`subagents${over ? ' over' : ''}`} aria-label="Subagents">
      <h3>Subagents <span className="count">{subagents.length}</span></h3>
      <ul ref={list}>
        {nested(subagents).map(({ subagent, depth }) => (
          <li key={subagent.id} style={{ marginLeft: Math.min(depth, 4) * 14 }}>
            <button aria-pressed={subagent.id === openId} title={subagent.description} onClick={() => onOpen(subagent.id)}>
              <span className="name">{subagent.description}</span>
              <span className={`details tone-${STATES[subagent.state].tone}`}>
                <span className="dot" />{STATES[subagent.state].label} · {subagent.type}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </aside>
  )
}

/** What one subagent has done, updated while it works. Watch only. */
export function SubagentView({ sessionId, subagent, onClose }: { sessionId: string; subagent: Subagent; onClose: () => void }) {
  const [output, setOutput] = useState<SubagentOutput>()
  const [problem, setProblem] = useState<string>()
  const scroller = useRef<HTMLDivElement>(null)
  const atEnd = useRef(true)

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let closed = false
    let size = -1
    const read = async () => {
      const result = await window.agentManager.readSubagent(sessionId, subagent.id, size)
      if (closed) return
      setProblem(result.ok ? undefined : result.detail)
      if (result.ok && result.output) {
        size = result.output.size
        setOutput(result.output)
      }
      timer = setTimeout(() => void read(), REFRESH)
    }
    void read()
    return () => {
      closed = true
      clearTimeout(timer)
    }
  }, [sessionId, subagent.id])

  // Follows new output, unless the user has scrolled up to read.
  useLayoutEffect(() => {
    if (atEnd.current) scroller.current!.scrollTop = scroller.current!.scrollHeight
  }, [output])

  const checkEnd = () => {
    const { scrollHeight, scrollTop, clientHeight } = scroller.current!
    atEnd.current = scrollHeight - scrollTop - clientHeight < 40
  }

  return (
    <section className="subagent" aria-label={subagent.description}>
      <header>
        <button autoFocus onClick={onClose}>Back to session</button>
        <h3>{subagent.description}</h3>
        <span className={`chip tone-${STATES[subagent.state].tone}`}><span className="dot" />{STATES[subagent.state].label}</span>
      </header>
      {problem && <p className="problem" role="alert">{problem}</p>}
      <div className="output" ref={scroller} tabIndex={0} onScroll={checkEnd}>
        {output?.entries.map((entry, index) => <Entry key={index} entry={entry} onToggle={checkEnd} />)}
        {!output && !problem && <p className="note">Reading…</p>}
        {output?.entries.length === 0 && <p className="note">Nothing yet.</p>}
      </div>
    </section>
  )
}

const HEADINGS = { task: 'Task', text: null, report: 'Report' }

/** `onToggle` is needed because opening a result moves the end without a scroll event. */
function Entry({ entry, onToggle }: { entry: SubagentEntry; onToggle: () => void }) {
  if (entry.kind !== 'tool') {
    const heading = HEADINGS[entry.kind]
    return <div className={`entry ${entry.kind}`}>{heading && <h4>{heading}</h4>}{entry.text}</div>
  }
  return (
    <details className={`entry tool${entry.failed ? ' failed' : ''}`} onToggle={onToggle}>
      <summary><strong>{entry.name}</strong> {entry.summary}{entry.failed && ' (failed)'}</summary>
      <pre>{entry.result ?? 'No result yet.'}</pre>
    </details>
  )
}
