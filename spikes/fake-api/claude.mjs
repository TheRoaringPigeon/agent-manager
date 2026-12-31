// Runs the real claude.exe away from the user's own sessions, settings and login.
// Usage: SPIKE_ROOT=<temp folder> SPIKE_PORT=<port> node claude.mjs <claude arguments>
// Runs in SPIKE_CWD, or <root>/work.
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'

export function isolatedEnv(root = process.env.SPIKE_ROOT, port = process.env.SPIKE_PORT) {
  if (!root || !port) throw new Error('Set SPIKE_ROOT and SPIKE_PORT')
  const dir = resolve(root)
  if (!existsSync(join(dir, 'spike-marker'))) throw new Error(`${dir} is not a spike folder`)
  const config = join(dir, 'config')
  if (!existsSync(config) || config.toLowerCase().startsWith(join(homedir(), '.claude').toLowerCase()))
    throw new Error('Refusing to run: bad config folder')
  // TERM_PROGRAM and the rest reveal the real terminal, and first-run setup then offers to change its settings.
  // Drop everything a surrounding Claude session would pass on, and any real credentials.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) =>
    !/^(CLAUDE|ANTHROPIC|AI_AGENT|SPIKE_|TERM_PROGRAM|VSCODE_|WT_|CURSOR_)/i.test(k)))
  return { ...env,
    CLAUDE_CONFIG_DIR: config,
    ANTHROPIC_CONFIG_DIR: join(dir, 'anthropic'),
    ANTHROPIC_BASE_URL: `http://127.0.0.1:${port}`,
    ANTHROPIC_API_KEY: readFileSync(join(dir, 'spike-marker'), 'utf8').trim(),
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    DISABLE_AUTOUPDATER: '1' }
}

export const claude = join(homedir(), '.local', 'bin', 'claude.exe')

if (process.argv[1]?.endsWith('claude.mjs')) {
  const cwd = process.env.SPIKE_CWD ?? join(resolve(process.env.SPIKE_ROOT ?? '.'), 'work')
  const r = spawnSync(claude, process.argv.slice(2), { env: isolatedEnv(), cwd, stdio: ['ignore', 'inherit', 'inherit'], timeout: 90000 })
  if (r.error) console.error(r.error.message)
  process.exit(r.status ?? 1)
}
