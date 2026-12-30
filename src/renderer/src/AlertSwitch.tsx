import { useEffect, useState } from 'react'

/** Turns Windows notifications on or off. */
export function AlertSwitch() {
  /** Null until the app says which it is. */
  const [on, setOn] = useState<boolean | null>(null)
  const [problem, setProblem] = useState<string>()
  useEffect(() => { void window.agentManager.getAlerts().then(setOn) }, [])
  const change = async (next: boolean) => {
    const result = await window.agentManager.setAlerts(next)
    if (result.ok) setOn(next)
    setProblem(result.ok ? undefined : result.detail)
  }
  return (
    <>
      <label className="alerts" title="Notify me when a session needs me or fails">
        <input type="checkbox" role="switch" checked={on ?? false} disabled={on === null}
          onChange={(event) => void change(event.target.checked)} />
        Alerts
      </label>
      <span className="problem" role="alert">{problem && `Could not save this. ${problem}`}</span>
    </>
  )
}
