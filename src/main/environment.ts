/**
 * Removes what electron-vite sets when it starts this app. Every program the app starts would inherit it,
 * and NODE_ENV=production makes `npm install` skip development packages without saying so.
 */
export function removeLauncherVariables(env: NodeJS.ProcessEnv): void {
  delete env.NODE_ENV
  delete env.NODE_ENV_ELECTRON_VITE
}
