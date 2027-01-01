import { mkdirSync, mkdtempSync, readdirSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { FIRST_PREFERENCES } from '../shared/preferences'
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

  it('remembers the other settings, one by one, and replaces only damaged ones', () => {
    const settings = new Settings(file)
    expect(settings.preferences).toEqual(FIRST_PREFERENCES)
    settings.setPreferences({ terminalSize: 18 })
    settings.setPreferences({ remoteControl: true })
    settings.setAlerts(false)
    expect(new Settings(file).preferences).toEqual({ ...FIRST_PREFERENCES, terminalSize: 18, remoteControl: true })
    writeFileSync(file, JSON.stringify({ preferences: { terminalSize: 1, alertBlocked: 'no', alertFinished: true } }))
    expect(new Settings(file).preferences).toEqual({ ...FIRST_PREFERENCES, alertFinished: true })
  })

  it('changes nothing if the choice cannot be saved', () => {
    // A file where the folder should be.
    writeFileSync(join(folder, 'new folder'), '')
    const settings = new Settings(file)
    expect(() => settings.setAlerts(false)).toThrow()
    expect(settings.alerts).toBe(true)
  })

  it('remembers how the app looks, apart from alerts', () => {
    const settings = new Settings(file, () => 'mon')
    settings.setAppearance({ palette: 'nord', animation: 'helix' })
    settings.setAlerts(false)
    const again = new Settings(file, () => 'mon')
    expect(again.appearance).toEqual({ palette: 'nord', animation: 'helix', rotate: true })
    expect(again.alerts).toBe(false)
  })

  it('brings another animation on a new day, and keeps it when the app starts again', () => {
    let day = 'mon'
    const settings = new Settings(file, () => day)
    settings.setAppearance({ animation: 'helix' })
    day = 'tue'
    const { animation } = settings.appearance
    expect(animation).not.toBe('helix')
    expect(settings.appearance.animation).toBe(animation)
    expect(new Settings(file, () => day).appearance.animation).toBe(animation)
  })

  it('brings another animation even if that cannot be saved, but no choice', () => {
    writeFileSync(join(folder, 'new folder'), '')
    const settings = new Settings(file, () => 'mon')
    const { animation } = settings.appearance
    expect(settings.appearance.animation).toBe(animation)
    expect(() => settings.setAppearance({ palette: 'nord' })).toThrow()
    expect(settings.appearance.palette).toBe('slate')
  })

  it('never writes over a file that cannot be read, and uses it once it can be', () => {
    // A folder in the file's place cannot be read, but is not missing either.
    const unreadable = join(folder, 'settings.json')
    mkdirSync(unreadable)
    const settings = new Settings(unreadable, () => 'mon')
    expect(settings.alerts).toBe(true)
    const { palette, animation } = settings.appearance
    expect(palette).toBe('slate')
    expect(settings.appearance.animation).toBe(animation)
    expect(() => settings.setAlerts(false)).toThrow()
    expect(() => settings.setAppearance({ palette: 'dark' })).toThrow()
    expect(settings.appearance).toEqual({ palette, animation, rotate: true })
    // Not even a new file to put in its place.
    expect(readdirSync(folder)).toEqual(['settings.json'])

    rmdirSync(unreadable)
    writeFileSync(unreadable, JSON.stringify({ alerts: false, appearance: { palette: 'nord', animation: 'helix', rotate: false } }))
    expect(settings.appearance).toEqual({ palette: 'nord', animation: 'helix', rotate: false })
    expect(settings.alerts).toBe(false)
  })

  it('keeps the other choices when a change is the first thing to read the file', () => {
    const unreadable = join(folder, 'settings.json')
    mkdirSync(unreadable)
    const settings = new Settings(unreadable, () => 'mon')
    rmdirSync(unreadable)
    writeFileSync(unreadable, JSON.stringify({ alerts: false, appearance: { palette: 'nord', animation: 'helix', rotate: false } }))
    settings.setAppearance({ palette: 'dark' })
    const again = new Settings(unreadable, () => 'mon')
    expect(again.appearance).toEqual({ palette: 'dark', animation: 'helix', rotate: false })
    expect(again.alerts).toBe(false)
  })
})
