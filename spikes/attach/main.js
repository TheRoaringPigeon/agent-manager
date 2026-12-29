// Spike: run `claude attach <id>` in an Electron window.
// Usage: electron . <session-id> [--auto "<text to type>" --out <folder>]
const { app, BrowserWindow, ipcMain } = require('electron')
const path = require('path')
const fs = require('fs')
const { execFileSync } = require('child_process')
const pty = require('node-pty')

const args = process.argv.slice(2)
const flag = (name) => (args.includes(name) ? args[args.indexOf(name) + 1] : null)
const id = args[0]
const autoText = flag('--auto')
const outDir = flag('--out')

if (!/^[0-9a-f]{8}$/.test(id || '')) {
  console.error('Pass the 8-character id of a background session (see: claude agents --json --all)')
  app.exit(1)
}

app.whenReady().then(() => {
  const claude = execFileSync('where.exe', ['claude'], { encoding: 'utf8' })
    .split(/\r?\n/).find((p) => p.endsWith('.exe'))
  const win = new BrowserWindow({
    width: 1100,
    height: 720,
    title: 'attach spike',
    webPreferences: { preload: path.join(__dirname, 'preload.js') }
  })
  let term = null
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))

  ipcMain.on('term:start', (_e, { cols, rows }) => {
    if (term) return
    term = pty.spawn(claude, ['attach', id], {
      name: 'xterm-256color', cols, rows, cwd: app.getPath('home'), env: process.env
    })
    term.onData((d) => { if (!win.isDestroyed()) win.webContents.send('term:data', d) })
    term.onExit(({ exitCode }) => { term = null; console.log('attach exited', exitCode) })
    if (autoText) auto().catch((e) => { console.error(e); app.exit(1) })
  })
  ipcMain.on('term:input', (_e, d) => term && term.write(d))
  ipcMain.on('term:resize', (_e, { cols, rows }) => term && term.resize(cols, rows))

  async function shot(name) {
    fs.writeFileSync(path.join(outDir, name + '.png'), (await win.webContents.capturePage()).toPNG())
    fs.writeFileSync(path.join(outDir, name + '.txt'),
      await win.webContents.executeJavaScript('window.readScreen()'))
  }
  // Types through the page's keyboard handling, the same route a person's typing takes.
  async function auto() {
    await wait(5000)
    await shot('1-attached')
    for (const ch of autoText) { win.webContents.sendInputEvent({ type: 'char', keyCode: ch }); await wait(15) }
    await wait(700)
    await shot('2-typed')
    win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' })
    win.webContents.sendInputEvent({ type: 'char', keyCode: 'Enter' })
    win.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' })
    await wait(12000)
    await shot('3-replied')
    win.setSize(800, 560)
    await wait(1500)
    await shot('4-resized')
    app.quit()
  }
  win.on('closed', () => { if (term) term.kill() })
  win.loadFile('index.html')
})
app.on('window-all-closed', () => app.quit())
