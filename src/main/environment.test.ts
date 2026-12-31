import { describe, expect, it } from 'vitest'
import { removeLauncherVariables } from './environment'

const cleaned = (env: NodeJS.ProcessEnv) => {
  removeLauncherVariables(env)
  return env
}

// As npm builds it, for a project in the folder `app`.
const NPM = [
  'C:\\dev\\app\\node_modules\\.bin', 'C:\\dev\\node_modules\\.bin', 'C:\\node_modules\\.bin',
  'C:\\Program Files\\nodejs\\node_modules\\npm\\node_modules\\@npmcli\\run-script\\lib\\node-gyp-bin'
].join(';')

describe('removeLauncherVariables', () => {
  it('removes what npm and electron-vite set, and keeps the settings of the user', () => {
    const kept = { PATH: 'C:\\bin', npm_config_fund: 'false', npm_config_prefix: 'C:\\npm', NODE_OPTIONS: '--trace-warnings' }
    const node = 'C:\\Program Files\\nodejs\\node.exe'
    expect(cleaned({
      ...kept, NODE_ENV: 'production', NODE_ENV_ELECTRON_VITE: 'production', ELECTRON_EXEC_PATH: 'C:\\dev\\app\\electron.exe',
      ELECTRON_MAJOR_VER: '45', ELECTRON_RENDERER_URL: 'http://localhost:5173', INIT_CWD: 'C:\\dev\\app', NODE: node,
      npm_node_execpath: node, npm_execpath: 'npm-cli.js', npm_command: 'run-script', npm_lifecycle_event: 'start',
      npm_package_name: 'app', npm_package_json: 'C:\\dev\\app\\package.json', npm_config_local_prefix: 'C:\\dev\\app',
      npm_config_user_agent: 'npm/11'
    })).toEqual(kept)
  })

  it('removes the folders npm puts first on PATH, also when one npm ran inside another', () => {
    expect(cleaned({ PATH: `${NPM};C:\\bin;C:\\Windows` }).PATH).toBe('C:\\bin;C:\\Windows')
    expect(cleaned({ PATH: `${NPM};${NPM};C:\\bin` }).PATH).toBe('C:\\bin')
  })

  it('keeps folders the user added, and a NODE that npm did not set', () => {
    const PATH = 'C:\\tools\\node_modules\\.bin;C:\\bin;C:\\other\\node_modules\\.bin'
    expect(cleaned({ PATH, NODE: 'mine' })).toEqual({ PATH, NODE: 'mine' })
    expect(cleaned({ PATH: `${NPM};C:\\bin;C:\\other\\node_modules\\.bin` }).PATH).toBe('C:\\bin;C:\\other\\node_modules\\.bin')
    expect(cleaned({})).toEqual({})
  })

  it('removes the editor npm falls back to, and keeps one the user chose', () => {
    const npm = { SYSTEMROOT: 'C:\\WINDOWS', npm_execpath: 'npm-cli.js' }
    const editorAfter = (env: NodeJS.ProcessEnv) => cleaned(env).EDITOR
    expect(cleaned({ ...npm, EDITOR: 'C:\\WINDOWS\\notepad.exe' })).toEqual({ SYSTEMROOT: 'C:\\WINDOWS' })
    for (const EDITOR of ['code --wait', 'notepad', 'C:\\tools\\notepad.exe', 'C:\\WINDOWS\\notepad.exe -w']) {
      expect(editorAfter({ ...npm, EDITOR })).toBe(EDITOR)
    }
    // Without npm, the user set it.
    expect(editorAfter({ SYSTEMROOT: 'C:\\WINDOWS', EDITOR: 'C:\\WINDOWS\\notepad.exe' })).toBe('C:\\WINDOWS\\notepad.exe')
  })
})
