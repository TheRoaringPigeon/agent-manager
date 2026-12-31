// Offers a pretend update before the board opens. The demo cannot install anything, so its installer always fails.
import assert from 'node:assert/strict'
import { checkWindow } from './launch.mjs'

const offer = { args: ['--update'], ready: 'text=agent-manager 9.9.9 is available' }

await checkWindow(async ({ page, shot }) => {
  await shot('update-offered')
  // Longer than two reads of the session list.
  await page.waitForTimeout(1_000)
  assert.equal(await page.locator('.board').count(), 0, 'the board waits for an answer')
  await page.keyboard.press('Enter')
  assert.ok(await page.getByRole('button', { name: 'Not now' }).isVisible(), 'a held Enter answers nothing')
  await page.getByRole('button', { name: 'Not now' }).click()
  await page.locator('.card').first().waitFor()
}, offer)

await checkWindow(async ({ page, shot }) => {
  // The pretend download can be over before the test looks, so the page records what it shows.
  await page.evaluate(() => {
    window.seen = []
    new MutationObserver(() => window.seen.push({
      heading: document.querySelector('h1')?.textContent ?? '',
      progress: document.querySelector('progress')?.value ?? 0,
      buttons: document.querySelectorAll('button').length
    })).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true })
  })
  await page.getByRole('button', { name: 'Install now' }).click()
  // Only for the picture, which shows a later screen if the test is slow.
  await page.waitForFunction(() => window.seen.some(({ progress }) => progress > 0))
  await shot('update-downloading')
  await page.getByRole('heading', { name: 'could not be installed' }).waitFor()
  const seen = await page.evaluate(() => window.seen)
  const downloading = seen.filter(({ heading }) => heading.startsWith('Downloading agent-manager 9.9.9'))
  assert.ok(downloading.some(({ progress }) => progress > 0), 'the download shows its progress')
  assert.ok(downloading.every(({ buttons }) => buttons === 0), 'the app cannot be used meanwhile')
  await page.getByText('The demo installs nothing.').waitFor()
  await shot('update-failed')
  await page.getByRole('button', { name: 'Continue' }).click()
  await page.locator('.card').first().waitFor()
}, offer)
