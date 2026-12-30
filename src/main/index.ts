import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, dialog, ipcMain, Menu, shell } from 'electron'
import { CHANNELS } from '../shared/sessions'
import { claudeBackend } from './claude'
import { demoBackend, demoIdes } from './demo'
import { addActions } from './actions'
import { Archive } from './archive'
import { removeLauncherVariables } from './environment'
import { installedIdes } from './ides'
import { Terminal } from './terminal'
import { SessionWatcher } from './watcher'

// Before anything is started, so that no IDE, terminal or `claude` inherits them.
removeLauncherVariables(process.env)

const demo = process.argv.includes('--demo')
// So that trying the demo, or testing with it, does not change what the real app remembers.
if (demo) app.setPath('userData', join(app.getPath('temp'), 'agent-manager-demo'))
// The demo reads from memory, so it can be quick, which keeps the window tests short.
const VISIBLE_DELAY = demo ? 300 : 3_000
const HIDDEN_DELAY = 10_000

const devUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL
const page = join(__dirname, '../renderer/index.html')
const pageUrl = devUrl ?? pathToFileURL(page).href

let win: BrowserWindow | null = null

const backend = demo ? demoBackend : claudeBackend
const archive = new Archive(demo ? null : join(app.getPath('userData'), 'archive.json'))
const watcher = new SessionWatcher(
  () => archive.read(backend.readSessions),
  (snapshot) => win?.webContents.send(CHANNELS.changed, snapshot),
  () => (win?.isVisible() && !win.isMinimized() ? VISIBLE_DELAY : HIDDEN_DELAY)
)

const terminal = new Terminal({
  data: (id, data) => win?.webContents.send(CHANNELS.terminalData, id, data),
  exit: (id) => win?.webContents.send(CHANNELS.terminalExit, id)
})

async function chooseFolder(): Promise<string | null> {
  if (!win) return null
  const { filePaths } = await dialog.showOpenDialog(win, { title: 'Folder for the new session', properties: ['openDirectory'] })
  return filePaths[0] ?? null
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1200,
    height: 760,
    minWidth: 720,
    minHeight: 420,
    title: demo ? 'agent-manager (demo)' : 'agent-manager',
    backgroundColor: '#1b212c',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  // Keep our title instead of the page's, so the demo is labelled.
  win.on('page-title-updated', (event) => event.preventDefault())
  // While minimized the next read may be a long wait away.
  win.on('restore', () => watcher.refresh())
  // A reloaded page opens its terminal again, which redraws it.
  win.webContents.on('did-start-navigation', (details) => {
    if (details.isMainFrame && !details.isSameDocument) terminal.close()
  })
  win.on('closed', () => {
    win = null
    terminal.close()
  })
  if (devUrl) void win.loadURL(devUrl)
  else void win.loadFile(page)
}

// The window only ever shows our own page. Web links go to the default browser.
app.on('web-contents-created', (_event, contents) => {
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  contents.on('will-navigate', (event) => {
    if (event.url !== pageUrl && event.url !== `${pageUrl}/`) event.preventDefault()
  })
  contents.on('will-attach-webview', (event) => event.preventDefault())
  contents.session.setPermissionRequestHandler((_contents, _permission, allow) => allow(false))
})

// A second launch brings the first window forward. The demo may run beside the real app.
if (!demo && !app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore()
    win?.focus()
  })
  addActions(ipcMain, { backend, archive, ides: demo ? demoIdes : installedIdes, watcher, terminal, chooseFolder })
  void app.whenReady().then(() => {
    if (!devUrl) Menu.setApplicationMenu(null)
    createWindow()
    watcher.start()
  })
  // node-pty can freeze the app while it quits if a terminal is still starting or closing.
  app.on('will-quit', (event) => {
    if (terminal.idle) return
    event.preventDefault()
    // The window is gone, so opening the app again must start a new one.
    app.releaseSingleInstanceLock()
    void terminal.finish(3_000).then((ended) => {
      if (ended) app.quit()
      // Skips the part of quitting that would freeze.
      else process.kill(process.pid)
    })
  })
  app.on('window-all-closed', () => {
    watcher.stop()
    app.quit()
  })
}
