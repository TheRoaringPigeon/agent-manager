import type { EventEmitter } from 'node:events'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { githubUpdater, Updates, type Updater } from './updates'

/** Stands in for the parts of NsisUpdater that are used. `made` has each one that was created. */
const library = vi.hoisted(() => ({ made: [] as object[], checkForUpdates: vi.fn(), downloadUpdate: vi.fn(), install: vi.fn() }))
vi.mock('electron-updater', async () => {
  const events = await import('node:events')
  return {
    NsisUpdater: class extends events.EventEmitter {
      checkForUpdates = library.checkForUpdates
      downloadUpdate = library.downloadUpdate
      install = library.install
      constructor() {
        super()
        library.made.push(this)
      }
    },
    CancellationToken: class {}
  }
})

const updater = { check: vi.fn<Updater['check']>(), download: vi.fn<Updater['download']>(), install: vi.fn<Updater['install']>() }
const onProgress = vi.fn()
const onQuestion = vi.fn()
const quit = vi.fn()
const never = () => new Promise<never>(() => {})
let updates: Updates

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetAllMocks()
  updater.check.mockResolvedValue('0.2.0')
  updater.download.mockResolvedValue()
  updater.install.mockResolvedValue()
  updates = new Updates(updater, onProgress, onQuestion, quit)
})
afterEach(() => { vi.useRealTimers() })

describe('checking for an update', () => {
  it('offers the newer version, and looks only once', async () => {
    expect(await updates.check()).toBe('0.2.0')
    expect(await updates.check()).toBe('0.2.0')
    expect(updater.check).toHaveBeenCalledTimes(1)
    expect(onQuestion).toHaveBeenCalledTimes(1)
    expect(updater.download).not.toHaveBeenCalled()
  })

  it('offers nothing when it fails, or when this copy does not update itself', async () => {
    updater.check.mockRejectedValue(new Error('offline'))
    expect(await updates.check()).toBeNull()
    expect(await new Updates(null, onProgress, onQuestion, quit).check()).toBeNull()
    expect(onQuestion).not.toHaveBeenCalled()
  })

  it('gives up after 5 seconds', async () => {
    updater.check.mockImplementation(never)
    const answer = vi.fn()
    void updates.check().then(answer)
    await vi.advanceTimersByTimeAsync(4_900)
    expect(answer).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(200)
    expect(answer).toHaveBeenCalledWith(null)
  })
})

describe('checking again because the user asked', () => {
  it('finds a release that came out since the start, which can then be installed', async () => {
    updater.check.mockResolvedValueOnce(null)
    expect(await updates.check()).toBeNull()
    expect(await updates.checkAgain()).toEqual({ ok: true, version: '0.2.0' })
    expect(await updates.install()).toEqual({ ok: true })
  })

  it('says why it failed', async () => {
    updater.check.mockRejectedValueOnce(new Error('offline'))
    expect(await updates.checkAgain()).toEqual({ ok: false, detail: 'offline' })
    expect(await new Updates(null, onProgress, onQuestion, quit).checkAgain()).toMatchObject({ ok: false })
    updater.check.mockImplementation(never)
    const answer = vi.fn()
    void updates.checkAgain().then(answer)
    await vi.advanceTimersByTimeAsync(21_000)
    expect(answer).toHaveBeenCalledWith({ ok: false, detail: 'GitHub did not answer within 20 seconds.' })
  })
})

describe('asking for the user', () => {
  it('does not when there is no update', async () => {
    updater.check.mockResolvedValue(null)
    expect(await updates.check()).toBeNull()
    expect(onQuestion).not.toHaveBeenCalled()
  })

  it('does when an install failed, but not when it worked', async () => {
    await updates.check()
    onQuestion.mockClear()
    await updates.install()
    expect(onQuestion).not.toHaveBeenCalled()
    updater.install.mockRejectedValueOnce(new Error('spawn EACCES'))
    await updates.install()
    expect(onQuestion).toHaveBeenCalledTimes(1)
  })
})

describe('starting the downloaded installer', () => {
  const here = process.execPath
  const start = async (file: string) => {
    library.downloadUpdate.mockResolvedValue([file])
    const github = githubUpdater()
    await github.check()
    await github.download(onProgress, new AbortController().signal)
    await github.install()
  }
  // The answer comes from setImmediate.
  beforeEach(() => {
    vi.useRealTimers()
    library.made.length = 0
    library.checkForUpdates.mockResolvedValue({ isUpdateAvailable: true, updateInfo: { version: '0.2.0' } })
    library.install.mockReturnValue(true)
  })

  it('works when the library reports nothing and the file is there', async () => {
    await expect(start(here)).resolves.toBeUndefined()
    expect(library.install).toHaveBeenCalledWith(false, true)
  })

  it('fails when the file is gone, which the library does not report', async () => {
    await expect(start(join(here, 'gone.exe'))).rejects.toThrow('The installer could not be started.')
  })

  it('fails when the library reports an error', async () => {
    library.install.mockImplementation(function (this: EventEmitter) {
      process.nextTick(() => this.emit('error', new Error('spawn elevate.exe ENOENT')))
      return true
    })
    await expect(start(here)).rejects.toThrow('The installer could not be started.')
  })

  it('fails when the library refuses without reporting an error', async () => {
    library.install.mockReturnValue(false)
    await expect(start(here)).rejects.toThrow('The installer could not be started.')
  })

  it('really tries again after another check', async () => {
    // Like the library, which ignores every install after the first.
    const tried = new Set<unknown>()
    library.install.mockImplementation(function (this: EventEmitter) {
      if (tried.has(this)) return false
      tried.add(this)
      if (tried.size === 1) this.emit('error', new Error('spawn EACCES'))
      return tried.size > 1
    })
    library.downloadUpdate.mockImplementation(async function (this: EventEmitter) {
      this.emit('download-progress', { percent: 40 })
      return [here]
    })
    const github = githubUpdater()
    const attempt = async () => {
      expect(await github.check()).toBe('0.2.0')
      await github.download(onProgress, new AbortController().signal)
      await github.install()
    }
    await expect(attempt()).rejects.toThrow('The installer could not be started.')
    await expect(attempt()).resolves.toBeUndefined()
    expect(onProgress).toHaveBeenCalledTimes(2)
    expect(library.made).toHaveLength(2)
    for (const one of library.made) {
      expect(one).toMatchObject({ logger: null, autoDownload: false, autoInstallOnAppQuit: false, disableWebInstaller: true })
    }
  })

  it('installs what was downloaded, also if another check ends meanwhile', async () => {
    library.downloadUpdate.mockResolvedValue([here])
    const github = githubUpdater()
    await github.check()
    await github.download(onProgress, new AbortController().signal)
    await github.check()
    await github.install()
    expect(library.install.mock.contexts[0]).toBe(library.made[0])
  })
})

describe('installing an update', () => {
  it('downloads, starts the installer, and only then quits', async () => {
    updater.download.mockImplementation(async (report) => report(40))
    updater.install.mockImplementation(async () => { expect(quit).not.toHaveBeenCalled() })
    expect(await updates.install()).toEqual({ ok: true })
    expect(onProgress).toHaveBeenCalledWith(40)
    expect(updater.install).toHaveBeenCalledTimes(1)
    expect(quit).toHaveBeenCalledTimes(1)
  })

  it('does not run twice at once', async () => {
    await Promise.all([updates.install(), updates.install()])
    expect(updater.download).toHaveBeenCalledTimes(1)
    expect(updater.install).toHaveBeenCalledTimes(1)
  })

  it('says why it failed, and does not quit', async () => {
    updater.download.mockRejectedValueOnce(new Error('sha512 checksum mismatch'))
    expect(await updates.install()).toEqual({ ok: false, detail: 'sha512 checksum mismatch' })
    expect(updater.install).not.toHaveBeenCalled()
    updater.install.mockRejectedValueOnce(new Error('spawn EACCES'))
    expect(await updates.install()).toEqual({ ok: false, detail: 'spawn EACCES' })
    expect(quit).not.toHaveBeenCalled()
  })

  it('refuses when no update was offered', async () => {
    updater.check.mockResolvedValue(null)
    expect(await updates.install()).toMatchObject({ ok: false })
    expect(updater.download).not.toHaveBeenCalled()
  })

  it('stops a download only when it makes no progress for a minute', async () => {
    let report = (_percent: number) => {}
    let signal: AbortSignal | undefined
    updater.download.mockImplementation((onReport, given) => { report = onReport; signal = given; return never() })
    const answer = vi.fn()
    void updates.install().then(answer)
    await vi.advanceTimersByTimeAsync(50_000)
    report(10)
    await vi.advanceTimersByTimeAsync(50_000)
    expect(answer).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(answer).toHaveBeenCalledWith({ ok: false, detail: 'The download stopped making progress.' })
    expect(signal?.aborted).toBe(true)
    expect(updater.install).not.toHaveBeenCalled()
  })
})
