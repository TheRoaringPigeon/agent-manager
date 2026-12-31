// Shows subagents on the board and in an open session, and watches their output.
import assert from 'node:assert/strict'
import { checkWindow } from './launch.mjs'

await checkWindow(async ({ app, page, shot }) => {
  const setSize = (w, h) => app.evaluate(({ BrowserWindow }, [w, h]) => BrowserWindow.getAllWindows()[0].setSize(w, h), [w, h])
  const view = page.locator('dialog.session')
  const list = view.getByRole('complementary', { name: 'Subagents' })
  const card = (name) => page.locator('.card', { hasText: name })

  await card('Add search to the recipe list').getByText('2 subagents working').waitFor()
  assert.equal(await card('Choose a database').getByText('subagent').count(), 0)

  await page.getByRole('button', { name: 'Add search to the recipe list' }).click()
  await view.locator('.xterm-rows').getByText('Demo terminal for 00000001').first().waitFor()
  assert.deepEqual(await list.locator('li .name').allTextContents(),
    ['Find where recipes are loaded', 'Build the search box', 'Check how other inputs are styled', 'Compare search libraries'])
  const left = (name) => list.getByRole('button', { name }).evaluate((e) => e.getBoundingClientRect().left)
  assert.ok(await left('Check how other inputs') > await left('Build the search box'), 'nested under the one that started it')
  await list.getByText('Stopped early').waitFor()
  assert.deepEqual(await view.locator('.strip dd').allTextContents(), ['feat/recipe-search', 'Opus 5.6', 'C:\\dev\\recipe-box'])
  assert.ok(await view.locator('.strip dd').evaluateAll((all) => all.every((e) => e.scrollWidth <= e.clientWidth)), 'nothing is cut off')

  // A finished one: its task, tools and report. The terminal behind keeps its size.
  const terminalSize = () => view.locator('.terminal-box').evaluate((e) => [e.clientWidth, e.clientHeight])
  const before = await terminalSize()
  await list.getByRole('button', { name: 'Find where recipes are loaded' }).click()
  const output = view.locator('.output')
  await output.locator('.report').getByText('The list uses loadRecipes').waitFor()
  await output.locator('.task').getByText('Find every place').waitFor()
  await output.getByText('(failed)').waitFor()
  assert.equal(await output.getByText('src/print.ts:40').isVisible(), false)
  await output.getByText('loadRecipes', { exact: false }).nth(0).waitFor()
  await output.locator('summary').first().click()
  await output.getByText('src/print.ts:40').waitFor()
  assert.deepEqual(await terminalSize(), before)
  await shot('subagent')

  // A working one keeps updating.
  await list.getByRole('button', { name: 'Build the search box' }).click()
  await output.getByText('Step 1 is done.').waitFor()
  const steps = await output.locator('.text').count()
  const moreThan = (n) => page.waitForFunction((n) => document.querySelectorAll('.output .text').length > n, n)
  await moreThan(steps)

  // It follows new output, until a tool's result is opened to read. A small window makes the output scroll.
  await setSize(900, 440)
  await page.waitForFunction(() => {
    const e = document.querySelector('.output')
    return e.scrollTop > 0 && e.scrollHeight - e.scrollTop - e.clientHeight < 2
  })
  // Clicked from inside the page, because Playwright may scroll first.
  const opened = await output.evaluate((e) => {
    e.querySelector('details:last-of-type summary').click()
    return { top: e.scrollTop, steps: e.querySelectorAll('.text').length }
  })
  await moreThan(opened.steps)
  assert.equal(await output.evaluate((e) => e.scrollTop), opened.top, 'the opened result stays in place')
  await setSize(1200, 760)

  // Escape goes back to the terminal, ready for typing, wherever focus is: on the dialog itself or in the list.
  await list.getByRole('heading', { name: 'Subagents' }).click()
  await page.keyboard.press('Escape')
  await output.waitFor({ state: 'detached' })
  await list.getByRole('button', { name: 'Build the search box' }).click()
  await output.waitFor()
  await list.getByRole('button', { name: 'Build the search box' }).focus()
  await page.keyboard.press('Escape')
  await output.waitFor({ state: 'detached' })
  await page.keyboard.type('hi')
  await page.keyboard.press('Enter')
  await view.locator('.xterm-rows').getByText('You said: hi').first().waitFor()
  await shot('subagent-list')

  // If the session stops meanwhile, Resume can be seen and clicked, but takes focus only on going back.
  await list.getByRole('button', { name: 'Find where recipes are loaded' }).click()
  await output.locator('.report').waitFor()
  await view.getByRole('button', { name: 'Stop session' }).click()
  const resume = view.getByRole('button', { name: 'Resume' })
  await resume.click({ trial: true })
  assert.equal(await resume.evaluate((e) => e === document.activeElement), false)
  await shot('subagent-session-stopped')
  await view.getByRole('button', { name: 'Back to session' }).click()
  await view.locator('.primary:focus').waitFor()
  await page.keyboard.press('Enter')
  await view.getByRole('button', { name: 'Stop session' }).waitFor()
  await view.locator('.xterm-rows').getByText('Demo terminal for 00000001').first().waitFor()
  await view.getByRole('button', { name: 'Close' }).click()

  // A session from another terminal has no terminal here, but its subagents can be watched.
  await page.getByRole('button', { name: 'Explain the logging setup' }).click()
  await view.getByText('open in another terminal').waitFor()
  assert.equal(await view.locator('.terminal-box').count(), 0)
  assert.equal(await view.getByRole('button', { name: 'Stop session' }).count(), 0)
  await list.getByRole('button', { name: 'List every log file' }).click()
  await output.locator('.report').waitFor()
  await shot('subagent-elsewhere')
  await view.getByRole('button', { name: 'Close' }).click()

  // In the smallest window the list is hidden, and opens over the terminal without resizing it.
  await setSize(720, 420)
  await page.getByRole('button', { name: 'Add search to the recipe list' }).click()
  await view.locator('.xterm-rows').getByText('Demo terminal for 00000001').first().waitFor()
  assert.equal(await list.count(), 0)
  const small = await terminalSize()
  assert.ok(small[0] > 640, `the terminal has the whole width, not ${small[0]}`)
  await shot('subagents-narrow')
  const show = view.getByRole('button', { name: 'Subagents 4' })
  await show.click()
  await list.locator('button:focus').waitFor()
  assert.deepEqual(await terminalSize(), small)
  await shot('subagents-narrow-open')

  // Escape closes only the list. So does a click beside it, and choosing a subagent.
  await page.keyboard.press('Escape')
  await list.waitFor({ state: 'detached' })
  assert.ok(await show.evaluate((e) => e === document.activeElement), 'focus goes back to the button')
  await show.click()
  await view.locator('.terminal-area').click({ position: { x: 20, y: 60 } })
  await list.waitFor({ state: 'detached' })
  await show.click()
  await list.getByRole('button', { name: 'Find where recipes are loaded' }).click()
  await output.locator('.report').waitFor()
  await list.waitFor({ state: 'detached' })
  await page.keyboard.press('Escape')
  await output.waitFor({ state: 'detached' })

  // Going back to the terminal by key closes it too, because Escape then goes to Claude.
  await show.click()
  await list.locator('button:focus').waitFor()
  await page.keyboard.press('Shift+Tab')
  await list.waitFor({ state: 'detached' })
  assert.ok(await page.evaluate(() => document.activeElement.classList.contains('xterm-helper-textarea')), 'focus is in the terminal')

  // It does not cover Resume after Stop.
  await show.click()
  await list.waitFor()
  await view.getByRole('button', { name: 'Stop session' }).click()
  await list.waitFor({ state: 'detached' })
  await resume.click()
  await view.getByRole('button', { name: 'Stop session' }).waitFor()
  await view.locator('.xterm-rows').getByText('Demo terminal for 00000001').first().waitFor()

  // In a wide window it is back beside the terminal. Hidden there, it stays hidden.
  await setSize(1200, 760)
  await view.getByRole('button', { name: 'Hide subagents' }).click()
  await list.waitFor({ state: 'detached' })
  await page.reload()
  await show.click()
  await list.waitFor()
  assert.equal(await page.evaluate(() => localStorage.getItem('subagents-hidden')), null)
})
