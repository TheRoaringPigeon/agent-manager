import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, dialog, ipcMain, Menu, Notification, screen, shell, type Display } from 'electron'
import { PALETTES, type PaletteId } from '../shared/appearance'
import { labelFor } from '../shared/labels'
import { CHANNELS, UPDATE_VIEW, type Session } from '../shared/sessions'
import { viewKey } from '../shared/viewKey'
import { groupByFolder } from '../shared/workspaces'
import { claudeBackend } from './claude'
import { demoBackend, demoFindRepository, demoIdes, demoOpenPage, demoUpdater } from './demo'
import { addActions } from './actions'
import { Alerts, Notices, wantsAlert } from './alerts'
import { Archive } from './archive'
import { removeLauncherVariables } from './environment'
import { installedIdes } from './ides'
import { findRepository } from './repositories'
import { Results } from './results'
import { Settings } from './settings'
import { Terminal } from './terminal'
import { githubUpdater, Updates } from './updates'
import { SessionWatcher } from './watcher'
import { keepPlace } from './windowPlace'

// Read before the next line removes it.
const devUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL
// Before anything is started, so that no IDE, terminal or `claude` inherits them.
removeLauncherVariables(process.env)

const demo = process.argv.includes('--demo')
/** Null for the installed app. */
const variant = demo ? 'demo' : app.isPackaged ? null : 'dev'
// So that the demo, and running from source, do not change what the installed app remembers. The lock
// that allows only one window is in this folder too, so the installed app can run beside the others.
if (demo) app.setPath('userData', join(app.getPath('temp'), 'agent-manager-demo'))
// The tests with the real Claude choose a folder of their own.
else if (variant && !app.commandLine.hasSwitch('user-data-dir')) app.setPath('userData', join(app.getPath('appData'), `agent-manager-${variant}`))
// Windows needs this for notifications, and shows it as their sender. It cannot contain spaces.
// The installed app's must match electron-builder.yml.
app.setAppUserModelId(variant ? `agent-manager.${variant}` : 'agent-manager')
// The demo reads from memory, so it can be quick, which keeps the window tests short.
const VISIBLE_DELAY = demo ? 300 : 3_000
const HIDDEN_DELAY = 10_000
/** Covers one wait between reads, and the moment Claude takes to say that a session has finished. */
const LINGER = demo ? 500 : 5_000

const page = join(__dirname, '../renderer/index.html')
const pageUrl = devUrl ?? pathToFileURL(page).href

let win: BrowserWindow | null = null
/** What the page shows: the open session's view key, null for the board, or other text for anything else. */
let viewing: string | null = null

const backend = demo ? demoBackend : claudeBackend
const archive = new Archive(demo ? null : join(app.getPath('userData'), 'archive.json'), backend.lastActive)
const settings = new Settings(demo ? null : join(app.getPath('userData'), 'settings.json'))
const results = new Results(demo ? null : join(app.getPath('userData'), 'seen.json'), LINGER, () => win?.isFocused() ?? false, backend.lastReply)
const alerts = new Alerts()
const notices = new Notices()

/** Draws the user back to the window. Its focus handler ends this. */
function flashUnlessFocused(): void {
  if (win && !win.isFocused()) win.flashFrame(true)
}

function alertAbout(session: Session): void {
  const key = viewKey(session)
  // The user can already see it.
  if (!win || (win.isFocused() && (viewing === null || viewing === key))) return
  const folder = groupByFolder([session])[0]!.name
  const notification = new Notification({ title: session.name, body: `${labelFor(session)}\n${folder}` })
  notification.on('click', () => {
    if (!win) return
    // The page cannot open it during an update, so it must not count as seen.
    const canOpen = viewing !== UPDATE_VIEW
    // The page opens it only after the window has focus. Until then the session open before would count as seen.
    if (canOpen) setViewing(key)
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
    if (canOpen) win.webContents.send(CHANNELS.viewOpen, key)
  })
  notices.add(session, notification)
  notification.show()
  flashUnlessFocused()
}

const watcher = new SessionWatcher(
  async () => {
    const snapshot = await archive.read(async () => {
      const list = await backend.readSessions()
      if (list.ok) await results.loadReplies(list.sessions)
      return list
    })
    // Nothing may be awaited from here on, or archiving a session meanwhile would be undone until the next read.
    return snapshot.ok ? { ok: true, sessions: results.mark(snapshot.sessions) } : snapshot
  },
  (snapshot) => {
    win?.webContents.send(CHANNELS.changed, snapshot)
    if (!snapshot.ok) return
    // Asked even when alerts are off, so that turning them on brings up nothing old.
    const news = alerts.next(snapshot.sessions)
    notices.update(snapshot.sessions, news)
    if (settings.alerts) news.filter(({ state }) => wantsAlert(settings.preferences, state)).forEach(alertAbout)
  },
  () => (win?.isVisible() && !win.isMinimized() ? VISIBLE_DELAY : HIDDEN_DELAY)
)

const setViewing = (key: string | null) => {
  viewing = key
  results.setViewing(key)
}

/** The user may have just seen a result, or what a notification was about. */
const updateSeen = () => {
  if (win?.isFocused()) notices.close(viewing)
  watcher.update((sessions) => results.mark(sessions))
}

const terminal = new Terminal({
  data: (id, data) => win?.webContents.send(CHANNELS.terminalData, id, data),
  exit: (id) => win?.webContents.send(CHANNELS.terminalExit, id)
})

const updater = () => {
  if (demo) return process.argv.includes('--update') ? demoUpdater : null
  return app.isPackaged ? githubUpdater() : null
}
const updates = new Updates(
  updater(),
  (percent) => win?.webContents.send(CHANNELS.updateProgress, percent),
  flashUnlessFocused,
  () => app.quit()
)

async function chooseFolder(): Promise<string | null> {
  if (!win) return null
  const { filePaths } = await dialog.showOpenDialog(win, { title: 'Folder for the new session', properties: ['openDirectory'] })
  return filePaths[0] ?? null
}

/** The main monitor first. The tests use only the laptop's own screen, if there is one, to stay out of the user's way. */
function usableDisplays(): Display[] {
  const primary = screen.getPrimaryDisplay()
  const all = [primary, ...screen.getAllDisplays().filter((d) => d.id !== primary.id)]
  const builtIn = app.commandLine.hasSwitch('built-in-screen') ? all.filter((d) => d.internal) : []
  return builtIn.length ? builtIn : all
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1200,
    height: 760,
    minWidth: 720,
    minHeight: 420,
    // `keepPlace` shows it, once it is where it was.
    show: false,
    title: `agent-manager ${app.getVersion()}${variant ? ` (${variant})` : ''}`,
    // Also what the page shows until it knows the colours.
    backgroundColor: PALETTES[settings.appearance.palette].colours.bg,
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
  win.on('focus', () => {
    win?.flashFrame(false)
    updateSeen()
  })
  // A reloaded page opens its terminal again, which redraws it.
  win.webContents.on('did-start-navigation', (details) => {
    if (details.isMainFrame && !details.isSameDocument) terminal.close()
  })
  win.on('closed', () => {
    win = null
    terminal.close()
    // Windows would keep them, but nothing would answer a click.
    notices.closeAll()
  })
  keepPlace(win, demo ? null : join(app.getPath('userData'), 'window.json'), usableDisplays().map((d) => d.workArea))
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
  const onViewing = (key: string | null) => {
    setViewing(key)
    updateSeen()
  }
  const onPalette = (palette: PaletteId) => win?.setBackgroundColor(PALETTES[palette].colours.bg)
  const onResume = (id: string) => alerts.resumed(id)
  const outside = demo
    ? { ides: demoIdes, findRepository: demoFindRepository, openPage: demoOpenPage }
    : { ides: installedIdes, findRepository, openPage: (url: string) => shell.openExternal(url) }
  addActions(ipcMain, { backend, archive, ...outside, settings, watcher, terminal, updates, version: app.getVersion(), chooseFolder, onViewing, onPalette, onResume })
  void app.whenReady().then(() => {
    if (!devUrl) Menu.setApplicationMenu(null)
    createWindow()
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
