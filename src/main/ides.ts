import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { Ide, Result } from '../shared/sessions'

export interface Ides {
  /** The installed ones, in the order to offer them. */
  list(): Ide[]
  open(id: string, folder: string): Promise<Result>
}

/**
 * To support another IDE, add it here. The first is the default. `file` is looked for in the usual
 * install folders. It must be an .exe that opens a folder given as its only argument: a .cmd would need a shell.
 */
const KNOWN: readonly (Ide & { file: string })[] = [
  { id: 'vscode', name: 'VS Code', file: 'Microsoft VS Code\\Code.exe' },
  { id: 'vscode-insiders', name: 'VS Code Insiders', file: 'Microsoft VS Code Insiders\\Code - Insiders.exe' },
  { id: 'cursor', name: 'Cursor', file: 'cursor\\Cursor.exe' },
  { id: 'windsurf', name: 'Windsurf', file: 'Windsurf\\Windsurf.exe' }
]

function find(file: string): string | undefined {
  const { LOCALAPPDATA, ProgramFiles } = process.env
  // Installed for this user only, or for everyone.
  const places = [LOCALAPPDATA && join(LOCALAPPDATA, 'Programs'), ProgramFiles].filter((place): place is string => Boolean(place))
  return places.map((place) => join(place, file)).find((path) => existsSync(path))
}

/** Without what another IDE's terminal or Electron adds, which these IDEs would take as meant for them. */
const cleanEnv = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(VSCODE|ELECTRON)_/i.test(name)))

export const installedIdes: Ides = {
  list: () => KNOWN.filter(({ file }) => find(file)).map(({ id, name }) => ({ id, name })),

  async open(id, folder) {
    const ide = KNOWN.find((known) => known.id === id)
    const path = ide && find(ide.file)
    if (!path) return { ok: false, detail: 'It is not installed any more.' }
    try {
      // An IDE would open an empty window or offer to create it.
      // Not statSync, which would freeze the app while Windows looks for an offline network share.
      const found = await stat(folder).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return null
        throw error
      })
      if (!found?.isDirectory()) return { ok: false, detail: `This folder no longer exists: ${folder}` }
      return await new Promise<Result>((done) => {
        // Detached and without shared input or output: it needs both to stay open when this app closes.
        const child = spawn(path, [folder], { detached: true, stdio: 'ignore', env: cleanEnv() })
        child.once('spawn', () => { child.unref(); done({ ok: true }) })
        child.once('error', (error) => done({ ok: false, detail: error.message }))
      })
    } catch (error) {
      // Such as a damaged .exe, or a network folder that cannot be reached.
      return { ok: false, detail: error instanceof Error ? error.message : String(error) }
    }
  }
}
