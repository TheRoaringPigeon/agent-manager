import { expect, it } from 'vitest'
import { removeLauncherVariables } from './environment'

it('removes what the launcher sets, and keeps the settings of the user and of the app', () => {
  const kept = { PATH: 'C:\\bin', npm_config_fund: 'false', ELECTRON_RENDERER_URL: 'http://localhost:5173' }
  const env = { ...kept, NODE_ENV: 'production', NODE_ENV_ELECTRON_VITE: 'production' }
  removeLauncherVariables(env)
  expect(env).toEqual(kept)
})
