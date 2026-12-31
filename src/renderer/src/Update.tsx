import { useEffect, useRef, useState, type ReactNode } from 'react'

type State =
  | { step: 'checking' | 'open' }
  | { step: 'offered'; version: string }
  /** The percentage is null until the download reports one. */
  | { step: 'installing'; version: string; percent: number | null }
  | { step: 'failed'; version: string; detail: string }

/** Offers a newer release before showing its children. They start only then, so no terminal can be open while it installs. */
export function Update({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ step: 'checking' })
  useEffect(() => {
    void window.agentManager.checkForUpdate().then((version) => setState(version ? { step: 'offered', version } : { step: 'open' }))
    return window.agentManager.onUpdateProgress((percent) =>
      setState((now) => (now.step === 'installing' ? { ...now, percent } : now)))
  }, [])
  const open = () => setState({ step: 'open' })
  const install = async (version: string) => {
    setState({ step: 'installing', version, percent: null })
    const result = await window.agentManager.installUpdate()
    // Otherwise the app is closing.
    if (!result.ok) setState({ step: 'failed', version, detail: result.detail })
  }

  switch (state.step) {
    case 'open':
      return children
    case 'checking':
      return <Screen title="Checking for updates…" />
    case 'offered':
      return (
        <Screen key="offered" title={`agent-manager ${state.version} is available`}>
          <p>The app closes while it installs, then the new version opens. Your sessions keep running.</p>
          <div className="choices">
            <button onClick={open}>Not now</button>
            <button className="primary" onClick={() => void install(state.version)}>Install now</button>
          </div>
        </Screen>
      )
    case 'installing': {
      const { percent } = state
      const done = percent !== null && percent >= 100
      return (
        <Screen key="installing" title={done ? 'Starting the installer…' : `Downloading agent-manager ${state.version}…`}>
          <progress aria-label="Download" max={100} value={percent ?? undefined} />
          <p>{percent === null ? 'Starting…' : `${Math.floor(percent)}%`}</p>
        </Screen>
      )
    }
    case 'failed':
      return (
        <Screen key="failed" title={`agent-manager ${state.version} could not be installed`}>
          <p>You can go on with the version you have. The app offers the update again the next time it starts.</p>
          <pre>{state.detail}</pre>
          <button className="primary" onClick={open}>Continue</button>
        </Screen>
      )
  }
}

/** Takes focus, so that screen readers read it, and a key held since the app was started cannot press a button. */
function Screen({ title, children }: { title: string; children?: ReactNode }) {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => ref.current!.focus(), [])
  return (
    <div className="app">
      <main className="message" ref={ref} tabIndex={-1}>
        <h1>{title}</h1>
        {children}
      </main>
    </div>
  )
}
