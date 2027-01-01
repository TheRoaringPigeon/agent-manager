import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { nothingHasFocus } from './Modal'

/** Something that just happened. Ongoing problems are shown where they matter instead, such as the board's warning. */
export interface Notification {
  /** What it is about. A newer one about the same thing replaces it. */
  id: string
  /** A problem stays until the user dismisses it or the same thing works. Good news goes by itself. */
  tone: 'good' | 'problem'
  text: ReactNode
  action?: { label: string; run: () => void }
  /** Moves focus to it, so that its button is next in line. Only for when what had focus is gone. */
  takesFocus?: boolean
}

type Shown = Notification & { key: number }

interface Notify {
  show: (notification: Notification) => void
  dismiss: (id: string) => void
}

const STAYS = 5_000
/** Longer, because the user has to decide and get there. */
const STAYS_WITH_ACTION = 10_000
/** How often to look again whether the user is done with one whose time is over. */
const LOOK_AGAIN = 1_000

const NotifyContext = createContext<Notify | null>(null)
const AreaContext = createContext<{ shown: Shown[]; top: Element | undefined; register: (area: Element) => () => void } | null>(null)

/** Never changes, so it is safe to use in effects and after waiting for something. */
export const useNotify = () => useContext(NotifyContext)!

export function Notifications({ children }: { children: ReactNode }) {
  const [shown, setShown] = useState<Shown[]>([])
  const [areas, setAreas] = useState<Element[]>([])
  const count = useRef(0)
  const notify = useMemo<Notify>(() => ({
    show: (notification) => {
      const key = ++count.current
      setShown((now) => [{ ...notification, key }, ...now.filter(({ id }) => id !== notification.id)])
    },
    dismiss: (id) => setShown((now) => (now.some((n) => n.id === id) ? now.filter((n) => n.id !== id) : now))
  }), [])
  const register = useMemo(() => (area: Element) => {
    setAreas((now) => [...now, area])
    return () => setAreas((now) => now.filter((a) => a !== area))
  }, [])
  // A dialog covers the page, and Chromium ignores clicks outside it.
  const top = areas.findLast((area) => area.closest('dialog')) ?? areas.at(-1)
  return (
    <NotifyContext value={notify}>
      <AreaContext value={{ shown, top, register }}>{children}</AreaContext>
    </NotifyContext>
  )
}

/**
 * Where notifications appear. The board and each dialog have one, and only the one on top shows them.
 * They float from the place in the page where this is, or with `corner` in the corner of the window.
 */
export function NotificationArea({ corner = false }: { corner?: boolean }) {
  const { shown, top, register } = useContext(AreaContext)!
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => register(ref.current!), [register])
  const here = top !== undefined && top === ref.current ? shown : []

  /** What had focus before the user went to a notification. Forgotten once used or once the user went elsewhere. */
  const before = useRef<Element>(null)
  useEffect(() => {
    // Otherwise someone who dismissed one while typing in a terminal would type into nothing.
    if (nothingHasFocus() && before.current instanceof HTMLElement && before.current.isConnected) {
      before.current.focus()
      before.current = null
    }
  }, [here.length])

  const list = (tone: Notification['tone']) => here.filter((n) => n.tone === tone).map((n) => <Snackbar key={n.key} notification={n} />)
  return (
    <div className={`notifications${corner ? ' corner' : ''}`} ref={ref}
      onFocus={({ relatedTarget }) => { if (relatedTarget && !ref.current!.contains(relatedTarget)) before.current = relatedTarget }}
      onBlur={({ relatedTarget }) => { if (relatedTarget && !ref.current!.contains(relatedTarget)) before.current = null }}>
      <div>
        {/* Both are always present, because screen readers announce changes inside them. */}
        <div role="alert">{list('problem')}</div>
        <div role="status">{list('good')}</div>
      </div>
    </div>
  )
}

/** Those that had their chance to take focus. Showing one again in another area must not give it a second one. */
const hadFocus = new WeakSet<Shown>()

function Snackbar({ notification }: { notification: Shown }) {
  const { id, tone, text, action, takesFocus } = notification
  const { dismiss } = useNotify()
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!takesFocus || hadFocus.has(notification)) return
    hadFocus.add(notification)
    // In a dialog the user is doing something else by now.
    if (!ref.current!.closest('dialog')) ref.current!.focus()
  }, [notification, takesFocus])

  useEffect(() => {
    if (tone === 'problem') return
    let timer: ReturnType<typeof setTimeout>
    const end = () => {
      // The whole notification having focus does not count, because it may have taken that itself.
      if (ref.current!.matches(':hover') || ref.current!.querySelector(':focus')) timer = setTimeout(end, LOOK_AGAIN)
      else dismiss(id)
    }
    timer = setTimeout(end, action ? STAYS_WITH_ACTION : STAYS)
    return () => clearTimeout(timer)
  }, [id, tone, action, dismiss])

  return (
    <div className={`snackbar is-${tone}`} ref={ref} tabIndex={-1}>
      <div className="text">{text}</div>
      {action && <button onClick={action.run}>{action.label}</button>}
      {/* The next one moves up at once, so the second click of a double click would dismiss that one unread. */}
      <button className="dismiss" aria-label="Dismiss" title="Dismiss" onClick={({ detail }) => { if (detail <= 1) dismiss(id) }}>
        <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8" /></svg>
      </button>
    </div>
  )
}
