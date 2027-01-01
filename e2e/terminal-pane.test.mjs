// Checks links, paste, copy, emoji and history in the terminal, mostly with invented output.
// Clipboard events are made here, so the real clipboard is never read or changed.
import assert from 'node:assert/strict'
import { checkWindow } from './launch.mjs'

const ID = '00000002'

await checkWindow(async ({ app, page, shot }) => {
  const rows = page.locator('dialog.session .xterm-rows')
  const shows = (text) => rows.getByText(text).first().waitFor()
  const print = (data) => app.evaluate(({ BrowserWindow }, args) =>
    BrowserWindow.getAllWindows()[0].webContents.send('terminal:data', ...args), [ID, data])

  /**
   * Where a text is. The mouse goes to this place and not to the element, because xterm.js replaces the elements of a
   * line whenever it draws it again, also when the mouse touches a link.
   */
  const placeOf = async (text) => {
    await shows(text)
    const place = await rows.evaluate((e, wanted) => {
      const texts = document.createTreeWalker(e, NodeFilter.SHOW_TEXT)
      while (texts.nextNode()) {
        if (!texts.currentNode.data.includes(wanted)) continue
        const { left, top, width, height } = texts.currentNode.parentElement.getBoundingClientRect()
        return [left + width / 2, top + height / 2]
      }
    }, text)
    assert.ok(place, `${text} is in the terminal`)
    return place
  }

  // Everything the page sends to the session, and every address given to the browser, which is replaced.
  await app.evaluate(({ ipcMain, shell }) => {
    globalThis.sent = ''
    globalThis.opened = []
    ipcMain.on('terminal:input', (_event, _id, data) => { globalThis.sent += data })
    shell.openExternal = async (url) => { globalThis.opened.push(url) }
  })
  const opened = () => app.evaluate(() => globalThis.opened)
  const clearSent = () => app.evaluate(() => { globalThis.sent = '' })
  const waitForSent = async (expected) => {
    const deadline = Date.now() + 10_000
    let sent
    do sent = await app.evaluate(() => globalThis.sent)
    while (sent.length < expected.length && Date.now() < deadline)
    assert.equal(sent, expected)
  }

  await page.getByRole('button', { name: 'Choose a database' }).click()
  await shows(`Demo terminal for ${ID}`)

  // Making the window taller keeps every line of the history.
  const said = Array.from({ length: 60 }, (_, i) => `You said: row ${i + 1}.`)
  const setHeight = (height) => app.evaluate(({ BrowserWindow }, h) => BrowserWindow.getAllWindows()[0].setSize(1200, h), height)
  await setHeight(500)
  await shows(/\[\d+ columns\]/)
  await page.evaluate(([id, lines]) => window.agentManager.sendInput(id, lines), [ID, said.map((_, i) => `row ${i + 1}.\r`).join('')])
  await shows(said.at(-1))
  assert.equal(await rows.getByText('columns]').count(), 0)
  await setHeight(760)
  await shows(/\[\d+ columns\]/)
  const seen = new Set()
  const look = async () => {
    // Two frames, so that the terminal has drawn the last change.
    const texts = await rows.evaluate((e) => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() =>
      done([...e.children].map((row) => row.textContent.trim()))))))
    for (const text of texts) seen.add(text)
  }
  await look()
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press('Shift+PageUp')
    await look()
  }
  assert.deepEqual(said.filter((line) => !seen.has(line)), [], 'no line is lost')
  for (let i = 0; i < 20; i++) await page.keyboard.press('Shift+PageDown')

  // A link can show one address and hold another, so the real one is shown first.
  await print('\x1b[2J\x1b[H\x1b]8;;https://example.com/real\x1b\\https://github.com/shown\x1b]8;;\x1b\\\r\n')
  const clickLink = async (answer) => {
    const [x, y] = await placeOf('https://github.com/shown')
    let message
    const onDialog = async (dialog) => {
      message = dialog.message()
      await dialog[answer]()
    }
    page.once('dialog', onDialog)
    // xterm.js looks for a link only when the mouse gets to another character, and remembers for a whole line that there
    // was none. If the mouse seems to leave the window, as when another one opens, it forgets the link. So each try
    // comes from another line. The question holds up the page, so a click that opened it returns once it is answered.
    const deadline = Date.now() + 10_000
    while (message === undefined && Date.now() < deadline) {
      await page.mouse.move(x, y + 60)
      await page.mouse.move(x, y)
      const found = await page.locator('.xterm-cursor-pointer').waitFor({ timeout: 500 }).then(() => true, () => false)
      if (found) await page.mouse.click(x, y)
    }
    page.off('dialog', onDialog)
    assert.match(message ?? 'The click did not ask to open the link', /https:\/\/example\.com\/real$/)
  }
  await clickLink('dismiss')
  assert.deepEqual(await opened(), [])
  await clickLink('accept')
  for (const deadline = Date.now() + 10_000; (await opened()).length === 0 && Date.now() < deadline;);
  assert.deepEqual(await opened(), ['https://example.com/real'])

  // Pasted text cannot end the paste early and press Enter.
  const paste = (text) => page.locator('.xterm-helper-textarea').evaluate((e, value) => {
    const clipboardData = new DataTransfer()
    clipboardData.setData('text/plain', value)
    e.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }))
  }, text)
  await print('\x1b[?2004h\x1b[2J\x1b[Hpaste ready\r\n')
  await shows('paste ready')
  await clearSent()
  await paste('one\r\ntwo')
  await waitForSent('\x1b[200~one\rtwo\x1b[201~')
  await clearSent()
  await paste('harmless\x1b[201~\r')
  await waitForSent('\x1b[200~harmless[201~\r\x1b[201~')

  // Copying clears the selection, so the next Ctrl+C reaches the session.
  await print('\x1b[2J\x1b[Hcopyme\r\n')
  await page.mouse.dblclick(...await placeOf('copyme'))
  const selection = page.locator('.xterm-selection div')
  await selection.first().waitFor({ state: 'attached' })
  const copied = await page.locator('.xterm-helper-textarea').evaluate((e) => {
    const clipboardData = new DataTransfer()
    e.dispatchEvent(new ClipboardEvent('copy', { clipboardData, bubbles: true, cancelable: true }))
    return clipboardData.getData('text/plain')
  })
  assert.equal(copied, 'copyme')
  // Checked before the key press, which would copy for real if text were still selected.
  await selection.first().waitFor({ state: 'detached' })
  await clearSent()
  await page.keyboard.press('Control+C')
  await waitForSent('\x03')

  // Emoji take two columns, so what follows lines up.
  await print('\x1b[2J\x1b[H✅ ok|\r\nno ok|\r\n')
  await shows('no ok|')
  const bars = await rows.evaluate((e) => [...e.children].slice(0, 2).map((row) => {
    const texts = document.createTreeWalker(row, NodeFilter.SHOW_TEXT)
    while (texts.nextNode()) {
      const at = texts.currentNode.data.indexOf('|')
      if (at < 0) continue
      const range = document.createRange()
      range.setStart(texts.currentNode, at)
      range.setEnd(texts.currentNode, at + 1)
      return Math.round(range.getBoundingClientRect().left)
    }
  }))
  assert.ok(bars[0] > 0)
  assert.ok(Math.abs(bars[0] - bars[1]) <= 1, `the bars are at ${bars}`)
  await shot('terminal-emoji')
})
