// A session that finishes unwatched gets a New badge, until the user opens it.
import assert from 'node:assert/strict'
import { checkWindow } from './launch.mjs'

await checkWindow(async ({ app, page, shot }) => {
  const view = page.locator('dialog.session')
  const card = (name) => page.locator('.card', { hasText: name })
  const badge = (name) => card(name).getByText('New', { exact: true })
  const button = (name) => card(name).getByRole('button')
  const close = () => view.getByRole('button', { name: 'Close' }).click()
  const setFocused = (focused) => app.evaluate(({ BrowserWindow }, value) => {
    const win = BrowserWindow.getAllWindows()[0]
    win.isFocused = () => value
    if (value) win.emit('focus')
  }, focused)
  /** The demo session works, and finishes about 3 seconds later. */
  const work = async (name) => {
    await button(name).click()
    await view.getByText('Demo terminal for').waitFor()
    await page.keyboard.type('work')
    await page.keyboard.press('Enter')
    await view.locator('.chip').getByText('Working').waitFor()
  }
  const finishes = (name) => card(name).getByText('Finished').waitFor()
  const [upload, chart] = ['Fix the broken image upload', 'Chart daily rainfall']

  await setFocused(true)
  assert.equal(await page.locator('.new').count(), 0, 'nothing is new when the app is first used')

  // One finishes while the user looks at the board, and one while they have another session open.
  await work(upload)
  await close()
  await finishes(upload)
  await badge(upload).waitFor()
  await work(chart)
  await close()
  await button('Add search to the recipe list').click()
  await badge(chart).waitFor({ state: 'attached' })
  await close()
  assert.equal(await page.locator('.new').count(), 2)
  assert.equal(await button(upload).evaluate((e) => document.getElementById(e.getAttribute('aria-describedby')).textContent), 'New')
  await shot('new')
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(720, 600))
  await page.waitForTimeout(300)
  await shot('new-narrow')

  // Opening one clears its badge only, and a reload brings none back.
  await button(upload).click()
  await badge(upload).waitFor({ state: 'detached' })
  await close()
  await page.reload()
  await badge(chart).waitFor()
  assert.equal(await page.locator('.new').count(), 1)

  // One that finishes in front of the user is not new, even if they close it at once.
  await work(chart)
  await view.locator('.chip').getByText('Finished').waitFor()
  await close()
  await page.waitForTimeout(1_000)
  assert.equal(await page.locator('.new').count(), 0)

  // While the user is in another program it is new, until they come back to it.
  await work(chart)
  await setFocused(false)
  await badge(chart).waitFor({ state: 'attached' })
  await setFocused(true)
  await badge(chart).waitFor({ state: 'detached' })
  await close()
})
