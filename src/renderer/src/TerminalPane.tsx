import { FitAddon } from '@xterm/addon-fit'
import { Unicode11Addon } from '@xterm/addon-unicode11'
import { Terminal } from '@xterm/xterm'
import '@xterm/xterm/css/xterm.css'
import { useEffect, useRef } from 'react'
import type { Result, TerminalSize } from '../../shared/sessions'
import { usePreferences } from './Preferences'

/** What Claude Code reads as a new line rather than send. */
const NEW_LINE = '\x1b\r'

/** Asks first, because a link's text can differ from its address. The main process opens it, in the browser. */
function openLink(uri: string): void {
  // The parsed form shows lookalike letters in a site's name as plain "xn--" codes.
  const address = new URL(uri).href
  if (confirm(`Open this address in your browser?\n\n${address}`)) window.open(address)
}

const colour = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name)

/** A live terminal. To reconnect, mount a new one with a different key. */
export function TerminalPane({ id, open, onEnd }: {
  id: string
  /** Called when the pane mounts and its size is known. In development React mounts it twice. */
  open: (size: TerminalSize) => Promise<Result>
  onEnd: (problem?: string) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const { terminalSize } = usePreferences().preferences
  const latestOpen = useRef(open)
  const latestOnEnd = useRef(onEnd)
  useEffect(() => {
    latestOpen.current = open
    latestOnEnd.current = onEnd
  })

  useEffect(() => {
    const api = window.agentManager
    const xterm = new Terminal({
      fontFamily: "'Cascadia Mono', Consolas, monospace",
      fontSize: terminalSize,
      // Neither this nor the colours can change while it is open, because the settings are on the board.
      theme: { background: colour('--bg'), foreground: colour('--text') },
      // Without this, making the window taller loses lines from the history.
      windowsPty: { backend: 'conpty', buildNumber: api.windowsBuild },
      // Needed to choose the Unicode version below.
      allowProposedApi: true,
      linkHandler: { activate: (_event, uri) => openLink(uri) }
    })
    const fit = new FitAddon()
    xterm.loadAddon(fit)
    // Emoji take two columns, as command-line programs expect.
    xterm.loadAddon(new Unicode11Addon())
    xterm.unicode.activeVersion = '11'
    xterm.open(box.current!)
    fit.fit()

    xterm.attachCustomKeyEventHandler((event) => {
      // Once the terminal has ended, Tab moves on to Reconnect or Resume. Shift+Tab stays, as it would lead to Stop.
      if (event.key === 'Tab' && !event.shiftKey && xterm.options.disableStdin) return false
      if (event.key === 'Enter' && event.shiftKey) {
        event.preventDefault()
        if (event.type === 'keydown') xterm.input(NEW_LINE)
        return false
      }
      // Left to the browser: paste, copy when text is selected, and our own close shortcut.
      const key = event.ctrlKey && !event.altKey ? event.key.toLowerCase() : ''
      return !(key === 'v' || (key === 'c' && xterm.hasSelection()) || (key === 'w' && event.shiftKey))
    })

    // xterm.js has already copied the text by now. Clearing it lets the next Ctrl+C reach Claude.
    xterm.element!.addEventListener('copy', () => xterm.clearSelection())
    // Runs before xterm.js's own handler. Escape could end the paste early, so that the rest counts as typing.
    xterm.element!.addEventListener('paste', (event) => {
      event.preventDefault()
      event.stopPropagation()
      xterm.paste((event.clipboardData?.getData('text/plain') ?? '').replaceAll('\x1b', ''))
    }, { capture: true })

    let disposed = false
    const end = (problem?: string) => {
      if (disposed) return
      xterm.options.disableStdin = true
      latestOnEnd.current(problem)
    }
    const stopData = api.onTerminalData((from, data) => { if (from === id) xterm.write(data) })
    const stopExit = api.onTerminalExit((from) => { if (from === id) end() })
    xterm.onData((data) => api.sendInput(id, data))
    xterm.onResize(({ cols, rows }) => api.resizeTerminal(id, { cols, rows }))
    const observer = new ResizeObserver(() => fit.fit())
    observer.observe(box.current!)

    void latestOpen.current({ cols: xterm.cols, rows: xterm.rows }).then((result) => { if (!result.ok) end(result.detail) })
    xterm.focus()

    return () => {
      disposed = true
      observer.disconnect()
      stopData()
      stopExit()
      api.closeTerminal(id)
      xterm.dispose()
    }
  }, [id, terminalSize])

  return <div className="terminal-box" ref={box} />
}
