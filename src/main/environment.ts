import { delimiter } from 'node:path'

/** What npm and electron-vite set for this project. Settings of the user, such as other `npm_config_` ones, are kept. */
const LAUNCHER = new RegExp(`^(${[
  // Makes `npm install` skip development packages without saying so.
  'NODE_ENV', 'NODE_ENV_ELECTRON_VITE',
  // Another electron-vite project would run this project's Electron, or show its page.
  'ELECTRON_EXEC_PATH', 'ELECTRON_MAJOR_VER', 'ELECTRON_RENDERER_URL',
  // Describe this project and the npm that started it.
  'INIT_CWD', 'npm_command', 'npm_execpath', 'npm_node_execpath', 'npm_lifecycle_.*', 'npm_package_.*',
  'npm_config_(local_prefix|global_prefix|node_gyp|npm_version|user_agent)'
].join('|')})$`, 'i')

/**
 * Removes what npm and electron-vite set when they start this app. Every program the app starts would inherit it,
 * and a session in another project could then run this project's tools.
 */
export function removeLauncherVariables(env: NodeJS.ProcessEnv): void {
  if (env.NODE === env.npm_node_execpath) delete env.NODE
  // npm's choice when the user made none. In an IDE's terminal, Git would open Notepad instead of the user's own editor.
  if (env.npm_execpath && env.EDITOR === `${env.SYSTEMROOT}\\notepad.exe`) delete env.EDITOR
  for (const name of Object.keys(env)) if (LAUNCHER.test(name)) delete env[name]
  if (env.PATH) env.PATH = withoutNpmFolders(env.PATH)
}

const isBin = (folder: string) => /[\\/]node_modules[\\/]\.bin$/i.test(folder)
const isNodeGyp = (folder: string) => /[\\/]run-script[\\/]lib[\\/]node-gyp-bin$/i.test(folder)

/**
 * npm puts `node_modules/.bin` of the project and of each folder above it first, then its own node-gyp folder. Only that
 * exact start is removed, once for each npm that ran inside another, so folders the user added stay.
 */
function withoutNpmFolders(path: string): string {
  const folders = path.split(delimiter)
  const end = folders.findIndex((folder) => !isBin(folder))
  return end > 0 && isNodeGyp(folders[end]!) ? withoutNpmFolders(folders.slice(end + 1).join(delimiter)) : path
}
