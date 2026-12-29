const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('term', {
  start: (size) => ipcRenderer.send('term:start', size),
  input: (data) => ipcRenderer.send('term:input', data),
  resize: (size) => ipcRenderer.send('term:resize', size),
  onData: (fn) => { ipcRenderer.on('term:data', (_e, d) => fn(d)) }
})
