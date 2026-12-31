import { EventEmitter } from 'node:events'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { installedIdes } from './ides'

const spawn = vi.hoisted(() => vi.fn())
vi.mock('node:child_process', () => ({ spawn }))

let root: string
const install = (...path: string[]) => {
  const file = join(root, ...path)
  mkdirSync(join(file, '..'), { recursive: true })
  writeFileSync(file, '')
  return file
}
/** The next program started reports this. */
const reports = (event: 'spawn' | 'error', ...args: unknown[]) => spawn.mockImplementationOnce(() => {
  const child = Object.assign(new EventEmitter(), { unref: vi.fn() })
  setImmediate(() => child.emit(event, ...args))
  return child
})

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'agent-manager-'))
  vi.stubEnv('LOCALAPPDATA', join(root, 'local'))
  vi.stubEnv('ProgramFiles', join(root, 'all users'))
  spawn.mockReset()
})
afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(root, { recursive: true, force: true })
})

it('lists what is installed, for one user or for everyone, with VS Code first', () => {
  expect(installedIdes.list()).toEqual([])
  install('local', 'Programs', 'cursor', 'Cursor.exe')
  install('all users', 'Microsoft VS Code', 'Code.exe')
  expect(installedIdes.list()).toEqual([{ id: 'vscode', name: 'VS Code' }, { id: 'cursor', name: 'Cursor' }])
})

it.each(['Devin\\Devin.exe', 'Windsurf\\Devin.exe', 'Windsurf\\Windsurf.exe'])('finds Devin, which was called Windsurf, at %s', async (file) => {
  const exe = install('local', 'Programs', file)
  expect(installedIdes.list()).toEqual([{ id: 'windsurf', name: 'Devin (Windsurf)' }])
  reports('spawn')
  expect(await installedIdes.open('windsurf', root)).toEqual({ ok: true })
  expect(spawn).toHaveBeenCalledExactlyOnceWith(exe, [root], expect.anything())
})

it('does not take the Devin command line program for the IDE', () => {
  install('local', 'devin', 'cli', 'bin', 'devin.exe')
  expect(installedIdes.list()).toEqual([])
})

it('lists an IDE once if both its old and new program are there, and opens the new one', async () => {
  // For one user and for everyone: the new program counts for more than the place.
  install('local', 'Programs', 'Windsurf', 'Windsurf.exe')
  const exe = install('all users', 'Devin', 'Devin.exe')
  expect(installedIdes.list()).toEqual([{ id: 'windsurf', name: 'Devin (Windsurf)' }])
  reports('spawn')
  expect(await installedIdes.open('windsurf', root)).toEqual({ ok: true })
  expect(spawn).toHaveBeenCalledExactlyOnceWith(exe, [root], expect.anything())
})

it('opens the folder without a shell, and without the variables of another IDE', async () => {
  const exe = install('local', 'Programs', 'Microsoft VS Code', 'Code.exe')
  vi.stubEnv('ELECTRON_RUN_AS_NODE', '1')
  vi.stubEnv('VSCODE_IPC_HOOK_CLI', 'x')
  reports('spawn')
  expect(await installedIdes.open('vscode', root)).toEqual({ ok: true })
  expect(spawn).toHaveBeenCalledExactlyOnceWith(exe, [root], expect.objectContaining({ detached: true, stdio: 'ignore' }))
  const { env, shell } = spawn.mock.calls[0]![2]
  expect(shell).toBeUndefined()
  expect(env).toHaveProperty('LOCALAPPDATA')
  expect(Object.keys(env).filter((name) => /^(VSCODE|ELECTRON)_/i.test(name))).toEqual([])
})

it('says why it could not open one', async () => {
  expect(await installedIdes.open('vscode', root)).toMatchObject({ ok: false })
  install('local', 'Programs', 'Microsoft VS Code', 'Code.exe')
  expect(await installedIdes.open('other', root)).toMatchObject({ ok: false })
  expect(await installedIdes.open('vscode', join(root, 'gone'))).toMatchObject({ ok: false, detail: expect.stringContaining('no longer exists') })
  expect(spawn).not.toHaveBeenCalled()
  reports('error', new Error('spawn EACCES'))
  expect(await installedIdes.open('vscode', root)).toEqual({ ok: false, detail: 'spawn EACCES' })
  // What Node does for a damaged .exe.
  spawn.mockImplementationOnce(() => { throw new Error('spawn EFTYPE') })
  expect(await installedIdes.open('vscode', root)).toEqual({ ok: false, detail: 'spawn EFTYPE' })
})
