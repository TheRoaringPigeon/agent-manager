// With remote control turned on but a login that does not allow it, as here, a session must still start and work.
// Whether it can really be reached from elsewhere needs a real login. See docs/FINDINGS.md.
import { checkRealClaude, say, startSession } from './launch.mjs'

await checkRealClaude(async ({ page }) => {
  await page.getByText('No Claude sessions yet').waitFor()
  await page.evaluate(() => window.agentManager.setPreferences({ remoteControl: true }))
  const view = await startSession(page)
  await say(page, view, 'hello')
  await view.getByText('Scripted: hello.').first().waitFor()
})
