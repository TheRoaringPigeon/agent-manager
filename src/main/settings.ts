import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { dayOf, FIRST_APPEARANCE, onDay, readSaved, withChoice, type Appearance, type SavedAppearance } from '../shared/appearance'

interface Saved {
  alerts: boolean
  appearance: SavedAppearance
}

/** Remembers whether the user wants alerts, and how the app looks. Alerts are on unless a saved choice says otherwise. */
export class Settings {
  private saved: Saved
  /** Why the file could not be read, until it can be. It still has the user's choices, so nothing may replace it. */
  private unread: unknown

  /** The demo has no file, so it forgets. It always starts with the same animation, so that tests see the same each time. */
  constructor(private readonly file: string | null, private readonly today = () => dayOf(new Date())) {
    this.saved = { alerts: true, appearance: file ? FIRST_APPEARANCE : { ...FIRST_APPEARANCE, day: today() } }
    this.load()
  }

  /** What is saved. If the file could not be read before, this tries again. */
  private get current(): Saved {
    if (this.unread) this.load()
    return this.saved
  }

  private load(): void {
    if (!this.file) return
    try {
      this.saved = read(this.file)
      this.unread = undefined
    } catch (error) {
      this.unread = error
    }
  }

  get alerts(): boolean {
    return this.current.alerts
  }

  /** Throws if the choice cannot be saved, and then nothing has changed. */
  setAlerts(alerts: boolean): void {
    this.save({ ...this.current, alerts })
  }

  /** How the app looks today. The first call on a new day can bring another animation. */
  get appearance(): Appearance {
    const saved = this.current
    const appearance = onDay(saved.appearance, this.today())
    if (appearance !== saved.appearance) {
      try {
        this.save({ ...saved, appearance })
      } catch {
        // Nobody asked for this change, so there is nobody to tell. It lasts until the app closes, or the file can be read.
        this.saved = { ...saved, appearance }
      }
    }
    const { palette, animation, rotate } = appearance
    return { palette, animation, rotate }
  }

  /** Throws like `setAlerts`. */
  setAppearance(choice: Partial<Appearance>): void {
    const saved = this.current
    this.save({ ...saved, appearance: withChoice(saved.appearance, choice, this.today()) })
  }

  private save(next: Saved): void {
    if (this.unread) throw this.unread
    if (this.file) {
      mkdirSync(dirname(this.file), { recursive: true })
      // Replaced in one step, so that a crash cannot leave half a file.
      writeFileSync(`${this.file}.new`, JSON.stringify(next, null, 2))
      renameSync(`${this.file}.new`, this.file)
    }
    this.saved = next
  }
}

/** A missing or damaged file gives the first values. Throws if the file cannot be read, for example while another program has it locked. */
function read(file: string): Saved {
  let saved: { alerts?: unknown; appearance?: unknown } | null = null
  try {
    saved = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    if (!(error instanceof SyntaxError) && (error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  return { alerts: saved?.alerts !== false, appearance: readSaved(saved?.appearance) }
}
