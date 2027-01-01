import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { CHANNELS, type AgentManagerApi } from '../shared/sessions'

function subscribe<Args extends unknown[]>(channel: string, listener: (...args: Args) => void): () => void {
  const handler = (_event: IpcRendererEvent, ...args: unknown[]) => listener(...(args as Args))
  ipcRenderer.on(channel, handler)
  return () => { ipcRenderer.off(channel, handler) }
}

const api: AgentManagerApi = {
  // The version looks like 10.0.26300.
  windowsBuild: Number(process.getSystemVersion().split('.')[2]),
  checkForUpdate: () => ipcRenderer.invoke(CHANNELS.updateCheck),
  checkForUpdateAgain: () => ipcRenderer.invoke(CHANNELS.updateCheckAgain),
  getVersion: () => ipcRenderer.invoke(CHANNELS.appVersion),
  installUpdate: () => ipcRenderer.invoke(CHANNELS.updateInstall),
  onUpdateProgress: (listener) => subscribe(CHANNELS.updateProgress, listener),
  getSnapshot: () => ipcRenderer.invoke(CHANNELS.get),
  onSnapshot: (listener) => subscribe(CHANNELS.changed, listener),
  startSession: (cwd) => ipcRenderer.invoke(CHANNELS.start, cwd),
  stopSession: (id) => ipcRenderer.invoke(CHANNELS.stop, id),
  archiveSession: (id) => ipcRenderer.invoke(CHANNELS.archive, id),
  restoreSession: (id) => ipcRenderer.invoke(CHANNELS.restore, id),
  chooseFolder: () => ipcRenderer.invoke(CHANNELS.chooseFolder),
  listIdes: () => ipcRenderer.invoke(CHANNELS.ides),
  openInIde: (ideId, cwd) => ipcRenderer.invoke(CHANNELS.ideOpen, ideId, cwd),
  findRepository: (sessionId) => ipcRenderer.invoke(CHANNELS.repositoryFind, sessionId),
  openRepository: (sessionId) => ipcRenderer.invoke(CHANNELS.repositoryOpen, sessionId),
  readSubagent: (sessionId, subagentId, size) => ipcRenderer.invoke(CHANNELS.subagentOutput, sessionId, subagentId, size),
  getAlerts: () => ipcRenderer.invoke(CHANNELS.alertsGet),
  setAlerts: (on) => ipcRenderer.invoke(CHANNELS.alertsSet, on),
  getAppearance: () => ipcRenderer.invoke(CHANNELS.appearanceGet),
  setAppearance: (choice) => ipcRenderer.invoke(CHANNELS.appearanceSet, choice),
  getPreferences: () => ipcRenderer.invoke(CHANNELS.preferencesGet),
  setPreferences: (choice) => ipcRenderer.invoke(CHANNELS.preferencesSet, choice),
  setViewing: (key) => ipcRenderer.send(CHANNELS.viewing, key),
  onOpenView: (listener) => subscribe(CHANNELS.viewOpen, listener),
  openTerminal: (id, size) => ipcRenderer.invoke(CHANNELS.terminalOpen, id, size),
  openTrustPrompt: (cwd, size) => ipcRenderer.invoke(CHANNELS.terminalTrust, cwd, size),
  sendInput: (id, data) => ipcRenderer.send(CHANNELS.terminalInput, id, data),
  resizeTerminal: (id, size) => ipcRenderer.send(CHANNELS.terminalResize, id, size),
  closeTerminal: (id) => ipcRenderer.send(CHANNELS.terminalClose, id),
  onTerminalData: (listener) => subscribe(CHANNELS.terminalData, listener),
  onTerminalExit: (listener) => subscribe(CHANNELS.terminalExit, listener)
}

contextBridge.exposeInMainWorld('agentManager', api)
