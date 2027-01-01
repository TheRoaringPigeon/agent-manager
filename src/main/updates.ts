import { existsSync } from 'node:fs'
import { CancellationToken, NsisUpdater } from 'electron-updater'
import type { Result, UpdateCheck } from '../shared/sessions'

/** Where newer versions come from: GitHub releases, or the demo. */
export interface Updater {
  /** The version of a newer release. Null if there is none. */
  check(): Promise<string | null>
  /** Reports percentages. Stops when the signal says so. */
  download(onProgress: (percent: number) => void, signal: AbortSignal): Promise<void>
  /** Starts the installer, which waits for the app to close. */
  install(): Promise<void>
}

/** Being offline must not hold up the app for longer. */
const CHECK_LIMIT = 5_000
/** When the user asked, and can go on meanwhile. */
const ASKED_LIMIT = 20_000
/** The user cannot do anything else meanwhile, so a download that hangs has to end. */
const STALL_LIMIT = 60_000

/** Offers a newer release at launch. Nothing is downloaded or installed unless the user says so. */
export class Updates {
  private checked: Promise<string | null> | undefined
  private installing: Promise<Result> | undefined

  constructor(
    /** Null if this copy of the app does not update itself. */
    private readonly updater: Updater | null,
    private readonly onProgress: (percent: number) => void,
    /** The page now waits for the user: a version is offered, or could not be installed. */
    private readonly onQuestion: () => void,
    private readonly quit: () => void
  ) {}

  /** The version to offer. Null if there is none, or if that cannot be found out quickly. Looks only once. */
  check(): Promise<string | null> {
    this.checked ??= this.lookUp()
    return this.checked
  }

  /** Looks again, because the user asked. What it finds can then be installed. */
  async checkAgain(): Promise<UpdateCheck> {
    if (!this.updater) return { ok: false, detail: 'Only the installed app can update itself.' }
    try {
      const version = await withLimit(this.updater.check(), ASKED_LIMIT)
      this.checked = Promise.resolve(version)
      return { ok: true, version }
    } catch (error) {
      return { ok: false, detail: error instanceof Error ? error.message : String(error) }
    }
  }

  /** Downloads the version, starts its installer and quits. An answer that is not ok means that nothing was installed. */
  install(): Promise<Result> {
    this.installing ??= this.run().finally(() => { this.installing = undefined })
    return this.installing
  }

  private async lookUp(): Promise<string | null> {
    if (!this.updater) return null
    try {
      const version = await withLimit(this.updater.check(), CHECK_LIMIT)
      if (version) this.onQuestion()
      return version
    } catch {
      // Offline, or GitHub has a problem. The next launch asks again.
      return null
    }
  }

  private async run(): Promise<Result> {
    if (!this.updater || !(await this.check())) return { ok: false, detail: 'There is no update.' }
    try {
      await this.download(this.updater)
      await this.updater.install()
    } catch (error) {
      this.onQuestion()
      return { ok: false, detail: error instanceof Error ? error.message : String(error) }
    }
    this.quit()
    return { ok: true }
  }

  private async download(updater: Updater): Promise<void> {
    const abort = new AbortController()
    let timer: NodeJS.Timeout | undefined
    try {
      await new Promise<void>((resolve, reject) => {
        const restart = () => {
          clearTimeout(timer)
          timer = setTimeout(() => {
            reject(new Error('The download stopped making progress.'))
            abort.abort()
          }, STALL_LIMIT)
        }
        restart()
        updater.download((percent) => {
          // A late report must not start the timer again.
          if (abort.signal.aborted) return
          restart()
          this.onProgress(percent)
        }, abort.signal).then(resolve, reject)
      })
    } finally {
      clearTimeout(timer)
    }
  }
}

async function withLimit<T>(answer: Promise<T>, limit: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  try {
    return await Promise.race([answer, new Promise<never>((_done, fail) => {
      timer = setTimeout(() => fail(new Error(`GitHub did not answer within ${limit / 1000} seconds.`)), limit)
    })])
  } finally {
    clearTimeout(timer)
  }
}

/** Works only in the packaged app, because electron-builder adds the file that says where the releases are. */
export function githubUpdater(): Updater {
  /** From the last check that worked. */
  let checked: NsisUpdater
  let downloaded: { updater: NsisUpdater; installer: string }
  return {
    async check() {
      // A new one each time, because the library ignores a second install, and a second download while one hangs.
      const updater = new NsisUpdater()
      updater.logger = null
      updater.autoDownload = false
      updater.autoInstallOnAppQuit = false
      updater.disableWebInstaller = true
      const found = await updater.checkForUpdates()
      checked = updater
      return found?.isUpdateAvailable ? found.updateInfo.version : null
    },
    async download(onProgress, signal) {
      // Another check may still end meanwhile.
      const updater = checked
      const token = new CancellationToken()
      signal.addEventListener('abort', () => token.cancel())
      updater.on('download-progress', ({ percent }) => onProgress(percent))
      downloaded = { updater, installer: (await updater.downloadUpdate(token))[0]! }
    },
    // Not quitAndInstall, because that quits even if the installer cannot be started.
    install: () => new Promise((resolve, reject) => {
      const { updater, installer } = downloaded
      // Its own words are about elevate.exe, which it tries next and we leave out.
      const fail = () => reject(new Error('The installer could not be started.'))
      updater.once('error', fail)
      // Shows the installer's own progress, and starts the new version. A failed start is reported before setImmediate,
      // except when the file is gone: then the library tries openPath, and ignores that this fails too.
      if (updater.install(false, true)) setImmediate(() => (existsSync(installer) ? resolve() : fail()))
      // It does not always report an error then.
      else fail()
    })
  }
}
