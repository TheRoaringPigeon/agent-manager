import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

/** Remembers whether the user wants alerts. They are on unless a saved choice says otherwise. */
export class Settings {
  alerts: boolean

  /** The demo has no file, so it forgets. */
  constructor(private readonly file: string | null) {
    this.alerts = !file || readAlerts(file)
  }

  /** Throws if the choice cannot be saved, and then nothing has changed. */
  setAlerts(alerts: boolean): void {
    if (this.file) {
      mkdirSync(dirname(this.file), { recursive: true })
      // Replaced in one step, so that a crash cannot leave half a file.
      writeFileSync(`${this.file}.new`, JSON.stringify({ alerts }, null, 2))
      renameSync(`${this.file}.new`, this.file)
    }
    this.alerts = alerts
  }
}

function readAlerts(file: string): boolean {
  try {
    const saved: unknown = JSON.parse(readFileSync(file, 'utf8'))
    return !(typeof saved === 'object' && saved !== null && 'alerts' in saved && saved.alerts === false)
  } catch {
    // Missing or damaged.
    return true
  }
}
