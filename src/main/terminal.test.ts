import { homedir } from 'node:os'
import type { IPty } from 'node-pty'
import { beforeEach, expect, it, vi } from 'vitest'
import { Terminal } from './terminal'

/**
 * Imitates node-pty: a resize before the first output is queued. The queue runs after our
 * data listeners, where an error is uncaught. Here that error comes out of `print`.
 */
class FakePty {
  sizes: number[] = []
  kill = vi.fn()
  _agent = { exitCode: undefined as number | undefined, _conoutSocketWorker: { dispose: vi.fn() }, _getConsoleProcessList: async () => [1234] }
  constructor(readonly cwd: string) {}
  private ready = false
  private queue: (() => void)[] = []
  private dataListeners = new Set<(data: string) => void>()
  private exitListeners = new Set<() => void>()

  onData = (listener: (data: string) => void) => this.add(this.dataListeners, listener)
  onExit = (listener: () => void) => this.add(this.exitListeners, listener)

  resize(cols: number): void {
    this.defer(() => {
      if (this._agent.exitCode !== undefined) throw new Error('Cannot resize a pty that has already exited')
      this.sizes.push(cols)
    })
  }

  print(data: string): void {
    for (const listener of [...this.dataListeners]) listener(data)
    this.ready = true
    for (const run of this.queue.splice(0)) run()
  }

  /** The program ends. node-pty reports it up to a second later. */
  finish(): void { this._agent.exitCode = 0 }
  reportExit(): void { for (const listener of [...this.exitListeners]) listener() }

  private add<T>(listeners: Set<T>, listener: T) {
    listeners.add(listener)
    return { dispose: () => { listeners.delete(listener) } }
  }

  private defer(run: () => void): void {
    if (this.ready) run()
    else this.queue.push(run)
  }
}

let ptys: FakePty[]
vi.mock('node-pty', () => ({
  spawn: (_file: string, _args: string[], { cwd }: { cwd: string }) => {
    const pty = new FakePty(cwd)
    ptys.push(pty)
    return pty as unknown as IPty
  }
}))

const size = (cols: number) => ({ cols, rows: 24 })
const nextTurn = () => new Promise((done) => setImmediate(done))
const events = { data: vi.fn(), exit: vi.fn() }
let terminal: Terminal
const open = (id: string) => {
  terminal.open(id, { file: 'x', args: [] }, size(80))
  return ptys.at(-1)!
}

beforeEach(() => {
  vi.clearAllMocks()
  ptys = []
  terminal = new Terminal(events)
})

it('runs a program in the folder it names, or else in the home folder', () => {
  terminal.open('trust', { file: 'x', args: [], cwd: 'C:\\dev\\app' }, size(80))
  expect(ptys.at(-1)!.cwd).toBe('C:\\dev\\app')
  expect(open('a').cwd).toBe(homedir())
})

it('survives an early resize of a program that has already ended', async () => {
  const pty = open('a')
  terminal.resize('a', size(100))
  pty.finish()
  expect(() => pty.print('gone')).not.toThrow()
  await nextTurn()
  expect(pty.sizes).toEqual([])
})

it('applies only the newest early size, and later sizes at once', async () => {
  const pty = open('a')
  terminal.resize('a', size(100))
  terminal.resize('a', size(120))
  pty.print('hello')
  await nextTurn()
  expect(pty.sizes).toEqual([120])
  terminal.resize('a', size(90))
  expect(pty.sizes).toEqual([120, 90])
})

it('ends a program that has not printed yet, and reports its exit', async () => {
  const pty = open('a')
  terminal.resize('a', size(100))
  terminal.end('a')
  pty.print('first')
  await nextTurn()
  expect(pty.kill).toHaveBeenCalledOnce()
  expect(pty.sizes).toEqual([])
  pty.reportExit()
  expect(events.exit).toHaveBeenCalledExactlyOnceWith('a')
})

it('frees the output worker of a program that ended by itself, without killing its old process id', async () => {
  const pty = open('a')
  pty.print('hello')
  await nextTurn()
  pty.finish()
  terminal.end('a')
  pty.reportExit()
  terminal.close('a')
  expect(pty._agent._conoutSocketWorker.dispose).toHaveBeenCalled()
  expect(pty.kill).not.toHaveBeenCalled()
})

it('does not kill a program that ended between being closed and its first output', async () => {
  const pty = open('a')
  terminal.close('a')
  pty.finish()
  pty.print('gone')
  await nextTurn()
  pty.reportExit()
  expect(pty.kill).not.toHaveBeenCalled()
  expect(pty._agent._conoutSocketWorker.dispose).toHaveBeenCalled()
})

it('ignores late output and the exit of a replaced terminal', async () => {
  const old = open('a')
  old.print('hello')
  await nextTurn()
  const next = open('b')
  expect(old.kill).toHaveBeenCalledOnce()
  old.print('late')
  old.reportExit()
  expect(events.data).toHaveBeenCalledExactlyOnceWith('a', 'hello')
  expect(events.exit).not.toHaveBeenCalled()
  next.print('hi')
  expect(events.data).toHaveBeenLastCalledWith('b', 'hi')
})

it('leaves node-pty no process ids to end later, when they may belong to another program', async () => {
  expect(await open('a')._agent._getConsoleProcessList()).toEqual([])
})
