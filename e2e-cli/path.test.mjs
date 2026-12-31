// Issue #12: a session in another folder must not find the tools of the project that the app was started from.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { checkRealClaude, say, startSession } from './launch.mjs'

const ours = join(process.cwd(), 'node_modules', '.bin').toLowerCase()
const found = execFileSync('where.exe', ['tsc'], { encoding: 'utf8', cwd: process.env.SystemRoot }).toLowerCase()
// npm puts them on PATH, and without that there is nothing to pass on.
assert.ok(found.includes(ours), 'this test was started with `npm run test:cli`')

await checkRealClaude(async ({ page, api }) => {
  const view = await startSession(page)
  // `echo` proves that the command ran, because where.exe finds nothing when all is well.
  await say(page, view, 'RUN where.exe tsc; echo looked')
  await view.getByText('Scripted: finished.').first().waitFor()
  assert.equal(api.results.length, 1)
  assert.match(api.results[0], /looked/)
  assert.ok(!api.results[0].toLowerCase().includes(ours), `the session found this project's tsc:\n${api.results[0]}`)
})
