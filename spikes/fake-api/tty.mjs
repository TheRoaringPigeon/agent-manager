// Drives claude in a terminal: node tty.mjs '<json steps>' <claude arguments>
// Steps: [["text to wait for", "keys to send"], ...]. Prints each new screen as plain text.
import pty from 'node-pty'
import { join, resolve } from 'node:path'
import { claude, isolatedEnv } from './claude.mjs'

const steps = JSON.parse(process.argv[2])
const cwd = process.env.SPIKE_CWD ?? join(resolve(process.env.SPIKE_ROOT), 'work')
const p = pty.spawn(claude, process.argv.slice(3), { cols: 110, rows: 40, cwd, env: isolatedEnv() })
const plain = (s) => s
  .replace(/\x1b\[(\d*)C/g, (_, n) => ' '.repeat(+n || 1))
  .replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '').replace(/\x1b\[[0-9;?]*[Hf]/g, '\n')
  .replace(/\x1b\[[0-9;?<>=]*[a-zA-Z]/g, '').replace(/\x1b./g, '')
let buf = '', quiet = 0, ticks = 0
p.onData((d) => { buf += d; quiet = 0 })
const timer = setInterval(() => {
  const squash = (s) => plain(s).replace(/\s+/g, '').toLowerCase()
  if (steps.length && squash(buf).includes(steps[0][0].replace(/\s+/g, '').toLowerCase())) {
    const [wait, keys] = steps.shift()
    console.log(`--- saw "${wait}", sending ${JSON.stringify(keys)}\n${plain(buf).replace(/\n\s*\n+/g, '\n')}`)
    buf = ''
    setTimeout(() => p.write(keys), 400)
    quiet = 0
  }
  // Still for 4 seconds, or 20 seconds in all.
  if (++quiet > 16 || ++ticks > 80) { console.log(`--- gave up. Screen:\n${plain(buf).replace(/\n\s*\n+/g, '\n')}`); p.kill(); process.exit(2) }
}, 250)
p.onExit(({ exitCode }) => { clearInterval(timer); console.log(`--- exited ${exitCode}\n${plain(buf).replace(/\n\s*\n+/g, '\n')}`); process.exit(0) })
