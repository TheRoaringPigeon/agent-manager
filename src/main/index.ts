import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, ipcMain, Menu, shell } from 'electron'
import { CHANNELS } from '../shared/sessions'
import { readSessions } from './claude'
import { readDemoSessions } from './demo'
import { SessionWatcher } from './watcher'

const VISIBLE_DELAY = 3_000
const HIDDEN_DELAY = 10_000

const demo = process.argv.includes('--demo')
const devUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL
const page = join(__dirname, '../renderer/index.html')
const pageUrl = devUrl ?? pathToFileURL(page).href

let win: BrowserWindow | null = null

const watcher = new SessionWatcher(
  demo ? readDemoSessions : readSessions,
  (snapshot) => win?.webContents.send(CHANNELS.changed, snapshot),
  () => (win?.isVisible() && !win.isMinimized() ? VISIBLE_DELAY : HIDDEN_DELAY)
)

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
  win.on('closed', () => { win = null })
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
  ipcMain.handle(CHANNELS.get, () => watcher.latest)
  void app.whenReady().then(() => {
    if (!devUrl) Menu.setApplicationMenu(null)
    createWindow()
    watcher.start()
  })
  app.on('window-all-closed', () => {
    watcher.stop()
    app.quit()
  })
}
