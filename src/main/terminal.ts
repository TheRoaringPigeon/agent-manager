import { homedir } from 'node:os'
import { spawn, type IPty } from 'node-pty'
import type { Result, TerminalSize } from '../shared/sessions'
import type { Command } from './backend'

interface Events {
  data(id: string, data: string): void
  exit(id: string): void
}

/** The private parts of node-pty used below. Optional, because an update may move them. */
interface Internals {
  _agent?: {
    exitCode?: number
    _conoutSocketWorker?: { dispose?(): void }
    _getConsoleProcessList?(): Promise<number[]>
  }
}

/**
 * How long after its first output a console may be closed. The first output is only Windows starting the
 * console. Closing it within about 40 ms of that makes the app freeze when it quits, even much later.
 */
const SETTLE_DELAY = 500

/**
 * A program in a terminal. node-pty queues a resize or kill made before the first output, and runs
 * it later where an error cannot be caught. So early ones are held here until its queue is done.
 */
class Program {
  private ready = false
  private settled = false
  private size: TerminalSize | null = null
  private killed = false

  constructor(readonly id: string, private readonly pty: IPty) {
    // kill() closes the console, which ends the program at once. It then also looks up process ids to
    // end, which fails and falls back to the old id 5 seconds later. Windows may have given that id to
    // another program by then, so the lookup finds nothing instead.
    const agent = this.internals
    if (agent?._getConsoleProcessList) agent._getConsoleProcessList = async () => []
    const first = pty.onData(() => {
      first.dispose()
      // node-pty is ready only after its own handler for this data, which runs after ours.
      setImmediate(() => {
        this.ready = true
        if (this.size) this.resizeNow(this.size)
      })
      setTimeout(() => {
        this.settled = true
        if (this.killed) this.killNow()
      }, SETTLE_DELAY)
    })
    // Frees node-pty's output thread, which it does itself only in kill(). That is not for programs
    // that have already ended.
    pty.onExit(() => this.internals?._conoutSocketWorker?.dispose?.())
  }

  write(data: string): void {
    this.pty.write(data)
  }

  resize(size: TerminalSize): void {
    this.size = size
    if (this.ready) this.resizeNow(size)
  }

  kill(): void {
    if (this.killed) return
    this.killed = true
    if (this.settled) this.killNow()
  }

  /**
   * Ends the program but leaves its console, which only closes with the app. For when the app must quit now.
   * Windows cannot reuse the id yet, because node-pty holds on to the program until it reports the exit.
   */
  abandon(): void {
    try { process.kill(this.pty.pid) } catch { /* already ended */ }
  }

  private get internals() {
    return (this.pty as Internals)._agent
  }

  /** True up to a second before node-pty reports the exit. */
  private get exited(): boolean {
    return this.internals?.exitCode !== undefined
  }

  private resizeNow({ cols, rows }: TerminalSize): void {
    if (this.killed || this.exited) return
    try { this.pty.resize(cols, rows) } catch { /* nothing left to resize */ }
  }

  private killNow(): void {
    if (this.exited) return
    try { this.pty.kill() } catch { /* already ended */ }
  }
}

/** The one open terminal. Closing it ends its program. For a session that only detaches, and the session keeps running. */
export class Terminal {
  private current: Program | null = null
  /** Includes closed ones until they exit. */
  private readonly running = new Set<Program>()
  private onIdle: (() => void) | null = null

  constructor(private readonly events: Events) {}

  open(id: string, command: Command, { cols, rows }: TerminalSize): Result {
    this.close()
    let pty: IPty
    try {
      pty = spawn(command.file, command.args, { name: 'xterm-256color', cols, rows, cwd: command.cwd ?? homedir(), env: process.env })
    } catch (error) {
      return { ok: false, detail: error instanceof Error ? error.message : String(error) }
    }
    const program = new Program(id, pty)
    this.current = program
    this.running.add(program)
    // A program that was closed or replaced may still print or exit. That is not reported.
    pty.onData((data) => { if (this.current === program) this.events.data(id, data) })
    pty.onExit(() => {
      this.running.delete(program)
      if (this.running.size === 0) this.onIdle?.()
      if (this.current !== program) return
      this.current = null
      this.events.exit(id)
    })
    return { ok: true }
  }

  /** True if no program is running, so that the app can quit without freezing. */
  get idle(): boolean {
    return this.running.size === 0
  }

  /** Closes the terminal and waits until every program has ended. If that takes too long, ends them by force and gives false. */
  async finish(timeout: number): Promise<boolean> {
    this.close()
    if (this.idle) return true
    return new Promise((done) => {
      const timer = setTimeout(() => {
        for (const program of this.running) program.abandon()
        done(false)
      }, timeout)
      this.onIdle = () => { clearTimeout(timer); done(true) }
    })
  }

  /** Input and sizes for a terminal that has closed are dropped. */
  write(id: string, data: string): void {
    if (this.current?.id === id) this.current.write(data)
  }

  resize(id: string, size: TerminalSize): void {
    if (this.current?.id === id) this.current.resize(size)
  }

  /** Ends the terminal of a session that was stopped, and reports the exit. */
  end(id: string): void {
    if (this.current?.id === id) this.current.kill()
  }

  close(id = this.current?.id): void {
    if (!this.current || this.current.id !== id) return
    const program = this.current
    this.current = null
    program.kill()
  }
}
