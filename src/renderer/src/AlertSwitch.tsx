import { useEffect, useState } from 'react'
import { useNotify } from './Notifications'

/** Turns Windows notifications on or off. */
export function AlertSwitch() {
  /** Null until the app says which it is. */
  const [on, setOn] = useState<boolean | null>(null)
  const notify = useNotify()
  useEffect(() => { void window.agentManager.getAlerts().then(setOn) }, [])
  const change = async (next: boolean) => {
    const result = await window.agentManager.setAlerts(next)
    if (result.ok) setOn(next)
    if (result.ok) notify.dismiss('alerts')
    else notify.show({ id: 'alerts', tone: 'problem', text: `Could not turn alerts ${next ? 'on' : 'off'}. ${result.detail}` })
  }
  return (
    <label className="alerts" title="Notify me about sessions. Settings has the choices.">
      <input type="checkbox" role="switch" checked={on ?? false} disabled={on === null}
        onChange={(event) => void change(event.target.checked)} />
      Alerts
    </label>
  )
}
