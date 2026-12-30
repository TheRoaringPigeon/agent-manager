import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { CHANNELS, type AgentManagerApi, type Snapshot } from '../shared/sessions'

const api: AgentManagerApi = {
  getSnapshot: () => ipcRenderer.invoke(CHANNELS.get),
  onSnapshot: (listener) => {
    const handler = (_event: IpcRendererEvent, snapshot: Snapshot) => listener(snapshot)
    ipcRenderer.on(CHANNELS.changed, handler)
    return () => { ipcRenderer.off(CHANNELS.changed, handler) }
  }
}

contextBridge.exposeInMainWorld('agentManager', api)
