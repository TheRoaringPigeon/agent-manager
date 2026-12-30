// Quits while a terminal is still starting. This used to freeze the app for good in about one of six tries, so it tries a few times.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import electronPath from 'electron'
import { _electron } from 'playwright-core'

const isRunning = (pid) => { try { process.kill(pid, 0); return true } catch { return false } }

async function quits(whenToClose) {
  const env = { ...process.env, npm_node_execpath: process.execPath }
  const app = await _electron.launch({ executablePath: electronPath, args: ['.', '--demo'], env })
  const page = await app.firstWindow()
  await page.waitForSelector('.card')
  const pid = await app.evaluate(() => process.pid)
  await page.evaluate(async (whenToClose) => {
    const { onTerminalData, openTerminal, closeTerminal } = window.agentManager
    const printed = new Promise((done) => { onTerminalData(() => done()) })
    await openTerminal('00000001', { cols: 80, rows: 24 })
    if (whenToClose === 'first output') await printed
    closeTerminal('00000001')
  }, whenToClose)
  // Not awaited, because the app may be gone before it answers.
  app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()).catch(() => {})
  for (const end = Date.now() + 8_000; isRunning(pid) && Date.now() < end;) await wait(100)
  if (!isRunning(pid)) return true
  execFileSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
  return false
}

for (const whenToClose of ['first output', 'first output', 'at once', 'at once']) {
  assert.ok(await quits(whenToClose), `the app quits after its terminal closes: ${whenToClose}`)
}
