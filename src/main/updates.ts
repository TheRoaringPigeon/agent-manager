import { existsSync } from 'node:fs'
import { CancellationToken, NsisUpdater } from 'electron-updater'
import type { Result } from '../shared/sessions'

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

  /** Downloads the version, starts its installer and quits. An answer that is not ok means that nothing was installed. */
  install(): Promise<Result> {
    this.installing ??= this.run().finally(() => { this.installing = undefined })
    return this.installing
  }

  private async lookUp(): Promise<string | null> {
    if (!this.updater) return null
    let timer: NodeJS.Timeout | undefined
    const limit = new Promise<null>((done) => { timer = setTimeout(done, CHECK_LIMIT, null) })
    try {
      const version = await Promise.race([this.updater.check(), limit])
      if (version) this.onQuestion()
      return version
    } catch {
      // Offline, or GitHub has a problem. The next launch asks again.
      return null
    } finally {
      clearTimeout(timer)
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

/** Works only in the packaged app, because electron-builder adds the file that says where the releases are. */
export function githubUpdater(): Updater {
  const updater = new NsisUpdater()
  updater.logger = null
  updater.autoDownload = false
  updater.autoInstallOnAppQuit = false
  updater.disableWebInstaller = true
  let installer = ''
  return {
    async check() {
      const found = await updater.checkForUpdates()
      return found?.isUpdateAvailable ? found.updateInfo.version : null
    },
    async download(onProgress, signal) {
      const token = new CancellationToken()
      signal.addEventListener('abort', () => token.cancel())
      updater.on('download-progress', ({ percent }) => onProgress(percent))
      installer = (await updater.downloadUpdate(token))[0]!
    },
    // Not quitAndInstall, because that quits even if the installer cannot be started.
    install: () => new Promise((resolve, reject) => {
      // Its own words are about elevate.exe, which it tries next and we leave out.
      const fail = () => reject(new Error('The installer could not be started.'))
      updater.once('error', fail)
      // Shows the installer's own progress, and starts the new version. A failed start is reported before setImmediate,
      // except when the file is gone: then the library tries openPath, and ignores that this fails too.
      if (updater.install(false, true)) setImmediate(() => (existsSync(installer) ? resolve() : fail()))
    })
  }
}
