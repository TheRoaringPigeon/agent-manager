import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import type { AgentManagerApi } from '../../shared/sessions'
import { App } from './App'
import { AppearanceProvider } from './Appearance'
import { Notifications } from './Notifications'
import { PreferencesProvider } from './Preferences'
import { Update } from './Update'
import './styles.css'

declare global {
  interface Window {
    agentManager: AgentManagerApi
  }
}

createRoot(document.getElementById('root')!).render(<StrictMode><AppearanceProvider><PreferencesProvider><Update><Notifications><App /></Notifications></Update></PreferencesProvider></AppearanceProvider></StrictMode>)
