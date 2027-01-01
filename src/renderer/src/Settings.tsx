import { useEffect, useState, type ReactNode } from 'react'
import { TERMINAL_SIZES, type Preferences } from '../../shared/preferences'
import type { UpdateCheck } from '../../shared/sessions'
import { AppearanceSettings } from './Appearance'
import { Modal } from './Modal'
import { NotificationArea, useNotify } from './Notifications'
import { useIdes } from './OpenInIde'
import { usePreferences } from './Preferences'
import { useInstall } from './Update'

/** A gear. Only a picture, because words would make the header wrap in a narrow window. */
export function SettingsButton({ onClick }: { onClick: () => void }) {
  return (
    <button className="settings-button" aria-label="Settings" title="Settings" onClick={onClick}>
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="2.2" />
        <circle cx="8" cy="8" r="4.6" />
        <path d="M8 1.2v2.2M8 12.6v2.2M1.2 8h2.2M12.6 8h2.2M3.2 3.2l1.55 1.55M11.25 11.25l1.55 1.55M3.2 12.8l1.55-1.55M11.25 4.75l1.55-1.55" />
      </svg>
    </button>
  )
}

const SECTIONS = { Appearance: AppearanceSettings, Sessions: SessionSettings, Alerts: AlertSettings, About }
type Section = keyof typeof SECTIONS

/** Each choice applies at once. */
export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const [section, setSection] = useState<Section>('Appearance')
  const { refresh } = usePreferences()
  useEffect(refresh, [refresh])
  const Contents = SECTIONS[section]
  return (
    <Modal className="settings" label="Settings" onClose={onClose}>
      <header>
        <h2>Settings</h2>
        <button onClick={onClose}>Close</button>
      </header>
      <NotificationArea />
      <div className="sections">
        <nav aria-label="Settings sections">
          {(Object.keys(SECTIONS) as Section[]).map((name) => (
            <button key={name} aria-current={name === section ? 'page' : undefined} onClick={() => setSection(name)}>{name}</button>
          ))}
        </nav>
        {/* The key makes each section start at its top. */}
        <section key={section} aria-label={section}>
          <h3>{section}</h3>
          <Contents />
        </section>
      </div>
    </Modal>
  )
}

/** Saves a choice, or says why it could not be saved. */
function useChoose() {
  const { change } = usePreferences()
  const notify = useNotify()
  return async (choice: Partial<Preferences>) => {
    const result = await change(choice)
    if (result.ok) notify.dismiss('preferences')
    else notify.show({ id: 'preferences', tone: 'problem', text: `Could not save the setting. ${result.detail}` })
  }
}

type Switch = { [Name in keyof Preferences]: Preferences[Name] extends boolean ? Name : never }[keyof Preferences]

function Choice({ name, label, children }: { name: Switch; label: string; children?: ReactNode }) {
  const { preferences } = usePreferences()
  const choose = useChoose()
  return (
    <div className="setting">
      <label>
        <input type="checkbox" checked={preferences[name]} onChange={({ target }) => void choose({ [name]: target.checked })} />
        {label}
      </label>
      {children}
    </div>
  )
}

function SessionSettings() {
  const { terminalSize } = usePreferences().preferences
  const choose = useChoose()
  const { ides, ide, choose: chooseIde } = useIdes()
  return (
    <>
      <Choice name="remoteControl" label="Start new sessions with remote control">
        <p>You can then continue them in the Claude app on your phone, or on claude.ai, with the same Claude account. It needs a Claude
          subscription. Only sessions started here from now on get it, and they keep it when this is turned off.</p>
      </Choice>
      {ide && (
        <div className="setting">
          <label>
            Open folders in
            <select value={ide.id} onChange={({ target }) => chooseIde(target.value)}>
              {ides.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
        </div>
      )}
      <div className="setting">
        <label>
          Terminal text size
          <select value={terminalSize} onChange={({ target }) => void choose({ terminalSize: Number(target.value) })}>
            {TERMINAL_SIZES.map((size) => <option key={size} value={size}>{size}</option>)}
          </select>
        </label>
        <div className="text-sample" aria-hidden="true" style={{ fontSize: terminalSize }}>❯ This is how a session's text looks</div>
      </div>
    </>
  )
}

function AlertSettings() {
  /** Null until the app says which it is. */
  const [on, setOn] = useState<boolean | null>(null)
  useEffect(() => { void window.agentManager.getAlerts().then(setOn) }, [])
  return (
    <>
      <div className="setting">
        <p>{on === false
          ? 'Alerts are off now. The switch at the top of the board turns them on.'
          : 'The switch at the top of the board turns all alerts off and on.'}</p>
      </div>
      <Choice name="alertBlocked" label="When a session needs me" />
      <Choice name="alertFailed" label="When a session fails" />
      <Choice name="alertFinished" label="When a session finishes">
        <p>Not for sessions that are open in another terminal.</p>
      </Choice>
    </>
  )
}

function About() {
  const [version, setVersion] = useState('')
  const [found, setFound] = useState<UpdateCheck | 'checking'>()
  const install = useInstall()
  useEffect(() => { void window.agentManager.getVersion().then(setVersion) }, [])
  const check = async () => {
    setFound('checking')
    setFound(await window.agentManager.checkForUpdateAgain())
  }
  const newer = typeof found === 'object' && found.ok ? found.version : null
  return (
    <>
      <div className="setting">agent-manager {version}</div>
      <div className="setting">
        {/* Not disabled while it looks, or it would lose focus. */}
        <button onClick={() => { if (found !== 'checking') void check() }}>Check for updates</button>
        {/* Always present, because screen readers announce changes inside it. */}
        <div role="status">
          {found === 'checking' ? <p>Checking…</p>
            : found && !found.ok ? <p>Could not check for updates. {found.detail}</p>
            : found && <p>{newer ? `agent-manager ${newer} is available. The app closes while it installs, and your sessions keep running.` : 'You have the newest version.'}</p>}
        </div>
      </div>
      {newer && <div className="setting"><button className="primary" onClick={() => install(newer)}>Install now</button></div>}
    </>
  )
}
