// Checks choosing colours and animations, that only working sessions move, and that a new day brings another animation.
import assert from 'node:assert/strict'
import { checkWindow } from './launch.mjs'

await checkWindow(async ({ app, page, shot }) => {
  const dialog = page.getByRole('dialog', { name: 'Settings' })
  const openDialog = () => page.getByRole('button', { name: 'Settings' }).click()
  const close = () => dialog.getByRole('button', { name: 'Close' }).click()
  const pick = async (name) => {
    await dialog.getByRole('radio', { name, exact: true }).click()
    await page.waitForFunction((wanted) => [...document.querySelectorAll('.settings :checked')].some((e) => e.parentElement.textContent === wanted), name)
  }
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  /** How many cards have moving and still pieces. */
  const cards = () => page.$$eval('.board .card', (all) => all.map((card) => ({
    working: card.classList.contains('state-working'),
    states: [...new Set([...card.querySelectorAll('.art *')].filter((e) => getComputedStyle(e).animationName !== 'none').map((e) => getComputedStyle(e).animationPlayState))]
  })))
  const NAMES = ['Comet', 'Tide', 'Aurora', 'Prism', 'Ripple', 'Equalizer', 'Starfield', 'Bubbles', 'Helix', 'Neon']
  const PALETTES = ['Slate', 'Dark', 'Claude Dark', 'GitHub Dimmed', 'Nord', 'Catppuccin Macchiato', 'Everforest Dark']

  // The computer that runs this may be set to show no animations.
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await shot('appearance-start')
  await openDialog()
  await shot('appearance-dialog')
  for (const [i, name] of NAMES.entries()) {
    await pick(name)
    await pick(PALETTES[i % PALETTES.length])
    await close()
    await page.locator(`.board .art-${name.toLowerCase()}`).first().waitFor()
    for (const { working, states } of await cards()) assert.deepEqual(states, [working ? 'running' : 'paused'], name)
    await shot(`appearance-${name.toLowerCase()}`)
    await openDialog()
  }

  // Windows' own setting against animations wins.
  await page.emulateMedia({ reducedMotion: 'reduce' })
  assert.ok((await cards()).every(({ states }) => states.join() === 'paused'))
  await page.emulateMedia({ reducedMotion: 'no-preference' })

  await pick('None')
  assert.equal(await page.locator('.board .art').count(), 0)

  // The colours reach the page, the window and the terminal, and stay after a reload.
  await pick('Nord')
  assert.equal(await background(), 'rgb(46, 52, 64)')
  assert.equal((await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getBackgroundColor())).toLowerCase(), '#2e3440')
  await page.reload()
  await page.waitForSelector('.card')
  assert.equal(await background(), 'rgb(46, 52, 64)')
  await openDialog()
  await pick('Helix')
  await close()

  // An open session covers the board, so nothing moves behind it.
  await page.locator('.card', { hasText: 'Add search' }).getByRole('button').click()
  const session = page.locator('dialog.session')
  await session.getByText('Demo terminal for').waitFor()
  assert.ok((await cards()).every(({ states }) => states.join() === 'paused'))
  await shot('appearance-terminal')
  await session.getByRole('button', { name: 'Close' }).click()

  // The next day brings another one, unless the user turned that off.
  const skipDays = (days) => app.evaluate((_electron, n) => {
    globalThis.RealDate ??= Date
    globalThis.Date = class extends globalThis.RealDate {
      constructor(...args) { args.length ? super(...args) : super(globalThis.RealDate.now() + n * 86_400_000) }
    }
  }, days)
  const shownAfterReload = async () => {
    await page.reload()
    await page.waitForSelector('.board .art')
    return page.$eval('.board .art', (e) => e.classList[1])
  }
  assert.equal(await shownAfterReload(), 'art-helix')
  await skipDays(2)
  const next = await shownAfterReload()
  assert.notEqual(next, 'art-helix')
  assert.equal(await shownAfterReload(), next)
  await openDialog()
  await dialog.getByRole('checkbox').click()
  await dialog.getByText('stays until you change it').waitFor()
  await skipDays(4)
  assert.equal(await shownAfterReload(), next)

  // A choice that cannot be saved is not shown as chosen.
  await app.evaluate(({ ipcMain, BrowserWindow }) => {
    BrowserWindow.getAllWindows()[0].setSize(720, 600)
    ipcMain.removeHandler('appearance:set')
    ipcMain.handle('appearance:set', () => ({ ok: false, detail: 'Test reason' }))
  })
  await shot('appearance-narrow-board')
  await openDialog()
  await dialog.getByRole('radio', { name: 'Dark', exact: true }).click()
  const problem = dialog.getByText('Could not save the appearance. Test reason')
  await problem.waitFor()
  assert.ok(await dialog.getByRole('radio', { name: 'Nord' }).isChecked())
  await shot('appearance-narrow')
  // It leaves Close free, in the smallest window and in the one the app first opens with.
  for (const [width, height] of [[720, 420], [1200, 760]]) {
    const before = await page.evaluate(() => innerHeight)
    await app.evaluate(({ BrowserWindow }, size) => BrowserWindow.getAllWindows()[0].setSize(...size), [width, height])
    await page.waitForFunction((old) => innerHeight !== old, before)
    const free = await dialog.getByRole('button', { name: 'Close' }).evaluate((e) => {
      const { left, right, top, bottom } = e.getBoundingClientRect()
      return [[left + 2, top + 2], [right - 2, bottom - 2]].every(([x, y]) => e.contains(document.elementFromPoint(x, y)))
    })
    assert.ok(free, `Close is free at ${width} x ${height}`)
    await shot(`appearance-problem-${width}`)
  }
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(720, 600))
  await page.waitForFunction(() => innerWidth <= 720)
  // The reason can be seen and dismissed also with the dialog scrolled down.
  const contents = dialog.getByRole('region', { name: 'Appearance' })
  await contents.evaluate((e) => e.scrollTo(0, e.scrollHeight))
  assert.ok(await contents.evaluate((e) => e.scrollTop) > 0, 'the dialog has to scroll')
  const isOnTop = () => problem.evaluate((e) => {
    const { left, top, width, height } = e.getBoundingClientRect()
    return e.contains(document.elementFromPoint(left + width / 2, top + height / 2))
  })
  assert.ok(await isOnTop(), 'the reason is in view')
  await shot('appearance-narrow-scrolled')
  await dialog.getByRole('button', { name: 'Dismiss' }).click()
  await problem.waitFor({ state: 'detached' })
  await close()

  // Until the page knows the colours, the window's own colour shows. Last, because it replaces the real answer.
  const pixel = () => app.evaluate(async ({ BrowserWindow }) => {
    const [blue, green, red] = (await BrowserWindow.getAllWindows()[0].webContents.capturePage()).toBitmap().subarray(4000, 4003)
    return `rgb(${red}, ${green}, ${blue})`
  })
  const waitForPixel = async (isRight, missing) => {
    const end = Date.now() + 10_000
    while (!isRight(await pixel())) {
      assert.ok(Date.now() < end, missing)
      await page.waitForTimeout(50)
    }
  }
  await app.evaluate(({ ipcMain }) => {
    const answer = new Promise((done) => { globalThis.answerAppearance = () => done({ palette: 'nord', animation: 'comet', rotate: false }) })
    ipcMain.removeHandler('appearance:get')
    ipcMain.handle('appearance:get', () => answer)
  })
  // Red tells the old page, which can stay on the screen after a reload, from the new one.
  const RED = 'rgb(255, 0, 0)'
  await page.evaluate(() => { document.body.style.background = 'red' })
  await waitForPixel((colour) => colour === RED, 'The old page did not turn red')
  await page.reload()
  await waitForPixel((colour) => colour !== RED, 'The old page stayed on the screen')
  // Long enough for the page to draw a colour of its own, if it has one.
  await page.waitForTimeout(1000)
  assert.equal(await pixel(), 'rgb(46, 52, 64)')
  assert.equal(await page.locator('.card').count(), 0)
  await app.evaluate(() => globalThis.answerAppearance())
  await page.waitForSelector('.card')
  assert.equal(await background(), 'rgb(46, 52, 64)')
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'dark')
})
