import { describe, expect, it } from 'vitest'
import { COLUMNS, columnFor, FALLBACK, visibleColumns, type Column } from './columns'
import type { Session } from './sessions'
import { timeAgo } from './time'
import { groupByFolder } from './workspaces'

const session = (cwd: string, startedAt = 0): Session =>
  ({ sessionId: `${cwd}${startedAt}`, id: null, name: 'x', cwd, state: 'done', live: true, archived: false, isNew: false, waitingFor: null, startedAt, subagents: [] })

describe('columns', () => {
  it('puts each state in the agreed column', () => {
    expect(columnFor('working').id).toBe('running')
    expect(columnFor('blocked').id).toBe('needs-you')
    expect(columnFor('done').id).toBe('done')
  })

  it('uses each id once and never claims a state twice', () => {
    const ids = [...COLUMNS, FALLBACK].map((c) => c.id)
    const states = COLUMNS.flatMap((c) => c.states)
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(states).size).toBe(states.length)
  })

  it('shows the fallback only when a state has no column', () => {
    const withoutDone: Column[] = COLUMNS.filter((c) => c.id !== 'done')
    expect(columnFor('done', withoutDone)).toBe(FALLBACK)
    expect(visibleColumns(['done'], withoutDone)).toContain(FALLBACK)
    expect(visibleColumns(['done'])).not.toContain(FALLBACK)
  })
})

describe('groupByFolder', () => {
  it('treats the same Windows folder written differently as one', () => {
    const groups = groupByFolder([session('C:\\Dev\\App', 1), session('c:/dev/app/', 2)])
    expect(groups).toHaveLength(1)
    expect(groups[0]!.sessions.map((s) => s.startedAt)).toEqual([2, 1])
  })

  it('keeps folders with the same name apart', () => {
    expect(groupByFolder([session('C:\\a\\app'), session('C:\\b\\app')]).map((g) => g.name)).toEqual(['app', 'app'])
  })
})

it('describes elapsed time', () => {
  const minute = 60_000
  expect(timeAgo(0, 30_000)).toBe('just now')
  expect(timeAgo(5 * minute, 0)).toBe('just now')
  expect(timeAgo(0, 59 * minute)).toBe('59m ago')
  expect(timeAgo(0, 60 * minute)).toBe('1h ago')
  expect(timeAgo(0, 48 * 60 * minute)).toBe('2d ago')
})
