// Opens a session's branch on the site that hosts its repository. The demo opens no browser.
import assert from 'node:assert/strict'
import { checkWindow } from './launch.mjs'

await checkWindow(async ({ page, shot }) => {
  const view = page.locator('dialog.session')
  const open = async (name) => {
    await page.getByRole('button', { name }).click()
    await view.getByRole('button', { name: 'Open in VS Code' }).waitFor()
  }
  const close = () => view.getByRole('button', { name: 'Close' }).click()
  await page.evaluate(() => localStorage.removeItem('ide'))

  await open('Choose a database')
  await view.getByRole('button', { name: 'Open in GitHub' }).click()
  await view.getByRole('status').getByText('Opening in GitHub…').waitFor()
  await shot('repository')
  await close()

  // A branch that Git does not find on the site opens the front page, and says so.
  await open('Add search to the recipe list')
  await view.getByRole('button', { name: 'Open in GitHub' }).click()
  await view.getByRole('status').getByText('Branch not found, so opening the front page…').waitFor()
  await shot('repository-not-found')
  await close()

  // Also for a session in another terminal. A failure says why.
  await open('Explain the logging setup')
  await view.getByRole('button', { name: 'Open in GitLab' }).click()
  await view.getByRole('alert').getByText('in GitLab. No browser was found.').waitFor()
  await close()

  // No button without a known site. The answer has come once the page has asked the same itself.
  await open('Tidy up old notes')
  assert.equal(await page.evaluate(() => window.agentManager.findRepository('demo-7')), null)
  assert.equal(await view.locator('.repository').count(), 0)
})
