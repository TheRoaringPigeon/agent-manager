import { createContext, useContext, useEffect, useLayoutEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { ANIMATION_IDS, ANIMATIONS, PALETTE_IDS, PALETTES, type Appearance, type PaletteId } from '../../shared/appearance'
import type { AppearanceResult } from '../../shared/sessions'
import { Art } from './Art'
import { useNotify } from './Notifications'

/** How often to ask whether a new day has brought another animation. */
const ASK_DELAY = 60_000

const Context = createContext<{ appearance: Appearance; change: (choice: Partial<Appearance>) => Promise<AppearanceResult> } | null>(null)
export const useAppearance = () => useContext(Context)!

const variables = (palette: PaletteId) => Object.entries(PALETTES[palette].colours).map(([name, colour]) => [`--${name}`, colour] as const)

/** Colours the page, and shows its children once the colours are known. That takes a moment, which the window fills with the right one. */
export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [appearance, setAppearance] = useState<Appearance | null>(null)
  useEffect(() => {
    const ask = () => void window.agentManager.getAppearance().then(setAppearance)
    ask()
    const timer = setInterval(ask, ASK_DELAY)
    return () => clearInterval(timer)
  }, [])
  const palette = appearance?.palette
  // Before the screen is drawn, and before a terminal reads them.
  useLayoutEffect(() => {
    if (!palette) return
    const { style } = document.documentElement
    for (const [name, colour] of variables(palette)) style.setProperty(name, colour)
    // Not in the stylesheet, because Chromium would then cover the window's colour with its own until the palette is known.
    style.colorScheme = 'dark'
  }, [palette])
  const change = async (choice: Partial<Appearance>) => {
    const result = await window.agentManager.setAppearance(choice)
    if (result.ok) setAppearance(result.appearance)
    return result
  }
  return appearance && <Context value={{ appearance, change }}>{children}</Context>
}

/** Chooses the colours and the animation. Each choice applies at once. */
export function AppearanceSettings() {
  const { appearance, change } = useAppearance()
  const notify = useNotify()
  const choose = async (choice: Partial<Appearance>) => {
    const result = await change(choice)
    if (result.ok) notify.dismiss('appearance')
    else notify.show({ id: 'appearance', tone: 'problem', text: `Could not save the appearance. ${result.detail}` })
  }
  return (
    <>
      <fieldset>
        <legend>Colours</legend>
        <div className="options">
          {PALETTE_IDS.map((id) => (
            <label key={id}>
              <span className="sample palette" style={Object.fromEntries(variables(id)) as CSSProperties}><i /><i /><i /></span>
              <input type="radio" name="palette" checked={appearance.palette === id} onChange={() => void choose({ palette: id })} />
              {PALETTES[id].name}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend>Session cards</legend>
        <p>They move while a session is working, and stand still otherwise.</p>
        <div className="options">
          {ANIMATION_IDS.map((id) => (
            <label key={id}>
              <span className="sample"><Art animation={id} moving /></span>
              <input type="radio" name="animation" checked={appearance.animation === id} onChange={() => void choose({ animation: id })} />
              {ANIMATIONS[id]}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="rotate">
        <input type="checkbox" checked={appearance.rotate} onChange={(event) => void choose({ rotate: event.target.checked })} />
        A random animation each day
      </label>
      <p>{appearance.rotate
        ? 'The one chosen above stays for today. Tomorrow brings another, and each comes once before one comes again.'
        : 'The one chosen above stays until you change it.'}</p>
    </>
  )
}
