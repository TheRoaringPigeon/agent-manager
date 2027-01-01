import { createContext, useContext, useEffect, useLayoutEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { ANIMATION_IDS, ANIMATIONS, PALETTE_IDS, PALETTES, type Appearance, type PaletteId } from '../../shared/appearance'
import type { AppearanceResult } from '../../shared/sessions'
import { Art } from './Art'
import { Modal } from './Modal'
import { NotificationArea, useNotify } from './Notifications'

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

/** A painter's palette. Only a picture, because words would make the header wrap in a narrow window. */
export function AppearanceButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="appearance-button" aria-label="Appearance" title="Appearance" onClick={onClick}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M8 1.5a6.5 6.5 0 1 0 0 13c1.3 0 1.6-.9 1.2-1.7-.5-1.1.1-2.1 1.3-2.1h1.6c1.4 0 2.4-1 2.4-2.6C14.5 4.3 11.6 1.5 8 1.5Z" />
        <circle cx="4.7" cy="8" r=".6" /><circle cx="6.5" cy="4.8" r=".6" /><circle cx="10.2" cy="4.9" r=".6" />
      </svg>
    </button>
  )
}

/** Chooses the colours and the animation. Each choice applies at once. */
export function AppearanceDialog({ onClose }: { onClose: () => void }) {
  const { appearance, change } = useAppearance()
  const notify = useNotify()
  const choose = async (choice: Partial<Appearance>) => {
    const result = await change(choice)
    if (result.ok) notify.dismiss('appearance')
    else notify.show({ id: 'appearance', tone: 'problem', text: `Could not save the appearance. ${result.detail}` })
  }
  return (
    <Modal className="appearance" label="Appearance" onClose={onClose}>
      <NotificationArea corner />
      {/* Scrolls instead of the dialog, whose scrollbar would take clicks meant for a notification on it. */}
      <div>
        <header>
          <h2>Appearance</h2>
          <button onClick={onClose}>Close</button>
        </header>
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
      </div>
    </Modal>
  )
}
