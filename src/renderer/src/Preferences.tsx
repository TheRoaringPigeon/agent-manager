import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Preferences } from '../../shared/preferences'
import type { Result } from '../../shared/sessions'

interface Value {
  preferences: Preferences
  change: (choice: Partial<Preferences>) => Promise<Result>
  /** Asks again what is in use, because a file that could not be read at the start may have been read since. */
  refresh: () => void
}

const Context = createContext<Value | null>(null)
export const usePreferences = () => useContext(Context)!

/** Shows its children once the preferences are known, because a terminal needs its text size from the start. */
export function PreferencesProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState<Preferences | null>(null)
  /** What the user changed since the app was last asked. */
  const changed = useRef<Partial<Preferences>>({})
  const refresh = useCallback(() => {
    const since = (changed.current = {})
    void window.agentManager.getPreferences().then((answer) => {
      // The answer can be older than a change. If the app was asked again, only the newest answer counts.
      if (changed.current === since) setPreferences({ ...answer, ...since })
    })
  }, [])
  useEffect(refresh, [refresh])
  const change = async (choice: Partial<Preferences>) => {
    const result = await window.agentManager.setPreferences(choice)
    if (result.ok) {
      Object.assign(changed.current, choice)
      setPreferences((now) => now && { ...now, ...choice })
    }
    return result
  }
  return preferences && <Context value={{ preferences, change, refresh }}>{children}</Context>
}
