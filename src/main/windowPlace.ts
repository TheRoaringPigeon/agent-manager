import { readFileSync, writeFileSync } from 'node:fs'
import type { BrowserWindow, Rectangle } from 'electron'

/** Where the window was. `bounds` is its place when it is not maximized. */
export interface WindowPlace {
  bounds: Rectangle
  maximized: boolean
}

/** The part of the title bar that must be in view, so that the user can drag the window. */
const GRIP = { width: 100, height: 30 }

/** Null if nothing usable is saved. The demo has no file, so it forgets. */
export function readPlace(file: string | null): WindowPlace | null {
  if (!file) return null
  try {
    const { bounds, maximized } = JSON.parse(readFileSync(file, 'utf8'))
    const { x, y, width, height } = bounds
    // Electron throws on anything but whole numbers.
    if (![x, y, width, height].every(Number.isSafeInteger) || width <= 0 || height <= 0) return null
    return { bounds: { x, y, width, height }, maximized: maximized === true }
  } catch {
    // Missing or damaged.
    return null
  }
}

/**
 * The same bounds if the user could reach the title bar there. Otherwise, such as when that monitor is gone,
 * the middle of the first area. Areas are the monitors without their taskbars.
 */
export function inView(bounds: Rectangle, areas: Rectangle[]): Rectangle {
  const reachable = areas.some((area) => {
    const across = Math.min(bounds.x + bounds.width, area.x + area.width) - Math.max(bounds.x, area.x)
    return across >= GRIP.width && bounds.y >= area.y && bounds.y + GRIP.height <= area.y + area.height
  })
  const area = areas[0]
  if (reachable || !area) return bounds
  const width = Math.min(bounds.width, area.width)
  const height = Math.min(bounds.height, area.height)
  return {
    x: area.x + Math.floor((area.width - width) / 2),
    y: area.y + Math.floor((area.height - height) / 2),
    width,
    height
  }
}

/** Puts a window that is still hidden where it was, shows it, and saves its place when it closes. */
export function keepPlace(win: BrowserWindow, file: string | null, areas: Rectangle[]): void {
  const saved = readPlace(file)
  const start = win.getBounds()
  const target = inView(saved?.bounds ?? start, areas)
  if (saved || target !== start) {
    // The first call can get the size wrong when it moves the window to a monitor with another scale.
    win.setBounds(target)
    win.setBounds(target)
  }
  const opened = win.getBounds()

  // Asking a minimized window whether it is maximized always gives no.
  let maximized = false
  win.on('maximize', () => { maximized = true })
  win.on('unmaximize', () => { maximized = false })
  if (saved?.maximized) win.maximize()
  win.show()

  const save = () => {
    if (!file) return
    // While maximized or minimized, this is the place it goes back to.
    const now = win.getNormalBounds()
    const moved = now.x !== opened.x || now.y !== opened.y || now.width !== opened.width || now.height !== opened.height
    // One the user left alone keeps its saved place. Otherwise rounding on a scaled monitor would make it grow at every
    // start, and it would not go back to a monitor that was unplugged for a while.
    const place: WindowPlace = { bounds: saved && !moved ? saved.bounds : now, maximized }
    try {
      writeFileSync(file, JSON.stringify(place, null, 2))
    } catch {
      // Not worth keeping the window open for.
    }
  }
  win.on('close', save)
  // Windows shuts down without closing it.
  win.on('session-end', save)
}
