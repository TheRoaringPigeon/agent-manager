/** What the user chose in the settings, apart from how the app looks. */
export interface Preferences {
  /** Which news causes an alert while alerts are on. */
  alertBlocked: boolean
  alertFailed: boolean
  alertFinished: boolean
  /** Whether sessions started here can be continued from the user's other devices. */
  remoteControl: boolean
  /** In pixels. One of `TERMINAL_SIZES`. */
  terminalSize: number
}

export const TERMINAL_SIZES = [10, 11, 12, 13, 14, 15, 16, 18, 20, 24]

export const FIRST_PREFERENCES: Preferences = { alertBlocked: true, alertFailed: true, alertFinished: false, remoteControl: false, terminalSize: 14 }

const SWITCHES = ['alertBlocked', 'alertFailed', 'alertFinished', 'remoteControl'] as const

/** The parts of a value that can be used. */
export function readPreferences(value: unknown): Partial<Preferences> {
  if (typeof value !== 'object' || value === null) return {}
  const given = value as Record<string, unknown>
  const size = TERMINAL_SIZES.find((s) => s === given.terminalSize)
  return {
    ...Object.fromEntries(SWITCHES.filter((name) => typeof given[name] === 'boolean').map((name) => [name, given[name]])),
    ...(size && { terminalSize: size })
  }
}
