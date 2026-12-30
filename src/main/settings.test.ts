import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Settings } from './settings'

let folder: string
let file: string
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'settings-test-'))
  file = join(folder, 'new folder', 'settings.json')
})
afterEach(() => rmSync(folder, { recursive: true }))

describe('Settings', () => {
  it('has alerts on until they are turned off, and remembers that', () => {
    const settings = new Settings(file)
    expect(settings.alerts).toBe(true)
    settings.setAlerts(false)
    expect(settings.alerts).toBe(false)
    expect(new Settings(file).alerts).toBe(false)
  })

  it.each(['', 'null', '[]', '{"alerts":"no"}'])('has alerts on if the file holds %j', (content) => {
    const damaged = join(folder, 'settings.json')
    writeFileSync(damaged, content)
    expect(new Settings(damaged).alerts).toBe(true)
  })

  it('changes nothing if the choice cannot be saved', () => {
    // A file where the folder should be.
    writeFileSync(join(folder, 'new folder'), '')
    const settings = new Settings(file)
    expect(() => settings.setAlerts(false)).toThrow()
    expect(settings.alerts).toBe(true)
  })
})
