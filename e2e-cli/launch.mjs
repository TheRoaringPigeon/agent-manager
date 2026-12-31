// Opens the built app with the real claude.exe, away from the user's own sessions, settings and login.
// Read the safety rules in docs/REAL_CLI_TESTS.md before changing this file.
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { delimiter, join, sep } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import { promisify } from 'node:util'
import electronPath from 'electron'
import { spawn } from 'node-pty'
import { _electron } from 'playwright-core'
import { startApi } from './api.mjs'

/** Invented. The real API would refuse it. */
const KEY = 'sk-ant-invented-key-for-tests-only'

/** Claude turns on bracketed paste once it is ready for typing. It has no official sign for this. See docs/FINDINGS.md. */
const READY = '\x1b[?2004h'

/** The same one the app finds. */
function findClaude() {
  const folders = [...(process.env.PATH ?? '').split(delimiter), join(homedir(), '.local', 'bin')]
  const found = folders.filter(Boolean).map((f) => join(f, 'claude.exe')).find((f) => existsSync(f))
  assert.ok(found, 'claude.exe is installed')
  return found
}

/** Answers what Claude would ask on its first run. Its own format, which may change. */
function prepare(config, work, url) {
  writeFileSync(join(config, '.claude.json'), JSON.stringify({
    hasCompletedOnboarding: true,
    customApiKeyResponses: { approved: [KEY.slice(-20)], rejected: [] },
    projects: { [work.replaceAll('\\', '/')]: { hasTrustDialogAccepted: true } }
  }))
  // Without a mode, sessions start in auto mode, which needs a safety check that the stand-in API does not answer.
  // The address is here too, because Claude refuses to resume a session if it was only in the environment.
  writeFileSync(join(config, 'settings.json'), JSON.stringify({
    env: { ANTHROPIC_BASE_URL: url },
    permissions: { defaultMode: 'default', allow: ['Bash(where.exe:*)'] }
  }))
}

function isolated(root, config, url) {
  // Nothing of a surrounding Claude session, the user's credentials, or the terminal, whose settings Claude may offer to change.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(CLAUDE|ANTHROPIC|AI_AGENT|TERM_PROGRAM|VSCODE_|WT_)/i.test(name)))
  return {
    ...env, CLAUDE_CONFIG_DIR: config, ANTHROPIC_CONFIG_DIR: join(root, 'anthropic'), ANTHROPIC_BASE_URL: url, ANTHROPIC_API_KEY: KEY,
    // Otherwise Claude leaves a folder for each session among the user's temporary files.
    CLAUDE_CODE_TMPDIR: join(root, 'temp'), CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1', DISABLE_AUTOUPDATER: '1'
  }
}

export async function checkRealClaude(run) {
  const claudePath = findClaude()
  // The long form, because Claude would not recognise a trusted folder under its short name, such as RUNNER~1.
  const root = mkdtempSync(join(realpathSync.native(tmpdir()), 'agent-manager-cli-'))
  const config = join(root, 'config')
  const work = join(root, 'work')
  mkdirSync(config)
  mkdirSync(work)
  mkdirSync(join(root, 'temp'))
  const api = await startApi()
  prepare(config, work, api.url)
  const env = isolated(root, config, api.url)
  /** Stands before every command, because without the folder it would act on the user's sessions. */
  const checkFolder = () => assert.ok(env.CLAUDE_CONFIG_DIR.startsWith(root + sep) && existsSync(env.CLAUDE_CONFIG_DIR), 'Claude uses the test folder')
  /** Runs claude.exe itself. */
  const claude = async (...args) => {
    checkFolder()
    return (await promisify(execFile)(claudePath, args, { env, cwd: work, timeout: 20_000, windowsHide: true })).stdout
  }
  const terminals = []
  /** Runs claude.exe in a normal terminal, away from the app, and waits until it is ready for typing. */
  const inTerminal = async (...args) => {
    checkFolder()
    const program = spawn(claudePath, args, { env, cwd: work, cols: 100, rows: 30 })
    // As in src/main/terminal.ts: kill() would look for process ids that are gone by then, and print an error.
    if (program._agent?._getConsoleProcessList) program._agent._getConsoleProcessList = async () => []
    const ended = new Promise((done) => program.onExit(done))
    let output = ''
    program.onData((data) => { output += data })
    terminals.push({ program, ended })
    for (const end = Date.now() + 20_000; !output.includes(READY); await wait(50)) {
      assert.ok(Date.now() < end, `Claude did not say that it is ready in a normal terminal:\n${output}`)
    }
    return {
      /** Separate from the text, because Claude takes both at once for something pasted. */
      say: async (text) => { program.write(text); await wait(300); program.write('\r') },
      press: (key) => program.write(key),
      /** Closes the terminal's window. */
      close: async () => { program.kill(); await ended }
    }
  }
  let app
  /** Opens the app with its data in a folder of the test. */
  const open = async (data = 'app') => {
    app = await _electron.launch({ executablePath: electronPath, args: ['.', '--built-in-screen', `--user-data-dir=${join(root, data)}`], env })
    const page = await app.firstWindow()
    page.setDefaultTimeout(20_000)
    // Notifications are kept instead of shown, and the folder dialog answers by itself.
    await app.evaluate(({ dialog, Notification }, folder) => {
      globalThis.shown = []
      Notification.prototype.show = function () { globalThis.shown.push(this) }
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
    }, work)
    return { app, page }
  }
  /** Closes the app, does what is asked, and opens it again. Another data folder makes it a first start. */
  const restart = async ({ whileClosed, data } = {}) => {
    await app.close()
    await whileClosed?.()
    return open(data)
  }
  let failed = false
  try {
    assert.deepEqual(JSON.parse(await claude('agents', '--json', '--all')), [], 'Claude starts without sessions')
    await run({ ...await open(), api, claude, inTerminal, work, restart })
  } catch (error) {
    failed = true
    // Only invented sessions can be on it. Each part gets 2 seconds, because a frozen app never answers.
    const ask = (question) => Promise.race([question, wait(2_000, 'No answer')]).catch((e) => e.message)
    const [main, screen, sessions] = await Promise.all([
      ask(app?.evaluate(() => 'answers')),
      ask(app?.windows()[0]?.evaluate(() => document.body.innerText)),
      ask(claude('agents', '--json', '--all'))
    ])
    console.error(`Main process: ${main}\nWindow:\n${screen}\nSessions:\n${sessions}\nWhat commands printed:\n${api.results.join('\n')}`)
    throw error
  } finally {
    await app?.close()
    for (const { program } of terminals) try { program.kill() } catch { /* It has ended. */ }
    await claude('daemon', 'stop', '--any').catch((error) => console.error(`Claude's background service may still run: ${error.message}`))
    await api.close()
    // The test's own error matters more.
    await remove(root).catch((error) => { if (!failed) throw error; console.error(error.message) })
  }
}

/** Something keeps the work folder open for a while after Claude has stopped, for longer when the computer is busy. */
async function remove(folder) {
  for (const end = Date.now() + 30_000; ;) {
    try {
      return rmSync(folder, { recursive: true, force: true })
    } catch (error) {
      if (Date.now() > end) throw new Error(`Left behind, because something still uses it: ${folder}`, { cause: error })
      await wait(250)
    }
  }
}

/**
 * Does what starts Claude in the open terminal, and waits until Claude is ready for typing. Before that it can lose a
 * space.
 */
export async function untilReady(page, start) {
  // Listens before the start, so that the sign cannot be missed.
  const ready = page.evaluate((sign) => new Promise((done, fail) => {
    let output = ''
    const finish = (then) => { stop(); clearTimeout(timer); then() }
    const stop = window.agentManager.onTerminalData((_id, data) => {
      output += data
      if (output.includes(sign)) finish(done)
    })
    const timer = setTimeout(() => finish(() => fail(new Error('Claude did not say that it is ready'))), 20_000)
  }), READY)
  await Promise.all([ready, start()])
}

/** Starts a session from the app, and leaves it open. */
export async function startSession(page) {
  await page.getByRole('button', { name: 'New session' }).first().click()
  await untilReady(page, () => page.getByRole('button', { name: 'Choose another folder…' }).click())
  const view = page.locator('dialog.session')
  await view.getByText('❯').first().waitFor()
  return view
}

/** Types into the open session, as the user would. */
export async function say(page, view, text) {
  await view.locator('.xterm').click()
  await page.keyboard.type(text, { delay: 10 })
  await view.getByText(text).first().waitFor()
  await page.keyboard.press('Enter')
}
