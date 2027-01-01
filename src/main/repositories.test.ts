import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { findRepository, parseRemote } from './repositories'

describe('parseRemote', () => {
  it.each([
    ['https://github.com/me/app.git', 'https://github.com/me/app'],
    ['https://github.com/me/my.app/', 'https://github.com/me/my.app'],
    ['https://github.com/me/app.git/', 'https://github.com/me/app'],
    ['git@github.com:/me/app', 'https://github.com/me/app'],
    ['https://me:secret@GitHub.com/me/app', 'https://github.com/me/app'],
    ['git@github.com:me/app.git', 'https://github.com/me/app'],
    ['github.com:me/app', 'https://github.com/me/app'],
    ['ssh://git@ssh.github.com:443/me/app.git', 'https://github.com/me/app'],
    ['git@gitlab.com:group/team/app.git', 'https://gitlab.com/group/team/app'],
    ['https://me@bitbucket.org/me/app.git', 'https://bitbucket.org/me/app']
  ])('reads %s', (remote, url) => {
    expect(parseRemote(remote)?.url).toBe(url)
  })

  it.each([
    'https://example.com/me/app', 'https://github.com.example.com/me/app', 'https://example.com/github.com/me/app',
    'https://example.com/@github.com/me/app', 'https://github.com@example.com/me/app', 'https://github.com/me',
    'https://github.com/me/app/issues', 'https://github.com/me/..', 'https://github.com/me/app?x=1', 'https://constructor/me/app',
    'C:\\dev\\app', 'C:/dev/app', '../app', 'file:///C:/dev/app', 'work:me/app', ''
  ])('refuses %s', (remote) => {
    expect(parseRemote(remote)).toBeNull()
  })

  it('handles an address with very many slashes at once', () => {
    const start = performance.now()
    expect(parseRemote(`https://github.com/me/app${'/'.repeat(200_000)}x`)).toBeNull()
    expect(performance.now() - start).toBeLessThan(1000)
  })
})

describe('findRepository', () => {
  let folder: string
  const git = (...args: string[]) => execFileSync('git', ['-C', folder, ...args], { encoding: 'utf8' }).trim()
  /** Leaves what a push or fetch would. */
  const push = (remote: string, branch: string) => {
    const tree = git('hash-object', '-t', 'tree', '-w', '--stdin')
    const commit = git('-c', 'user.name=t', '-c', 'user.email=t@example.com', 'commit-tree', tree, '-m', 'x')
    git('update-ref', `refs/remotes/${remote}/${branch}`, commit)
  }

  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'agent-manager-'))
    git('init', '-q')
  })
  afterEach(() => rmSync(folder, { recursive: true, force: true }))

  it('finds the branch on each site', async () => {
    for (const [host, site, between] of [['github.com', 'GitHub', '/tree/'], ['gitlab.com', 'GitLab', '/-/tree/'], ['bitbucket.org', 'Bitbucket', '/branch/']] as const) {
      git('remote', 'add', 'origin', `git@${host}:me/app.git`)
      push('origin', 'fix/#1')
      expect(await findRepository(folder, 'fix/#1')).toEqual({ site, url: `https://${host}/me/app${between}fix/%231`, showsBranch: true })
      git('remote', 'remove', 'origin')
    }
  })

  it('finds the front page without a pushed branch', async () => {
    git('remote', 'add', 'origin', 'https://github.com/me/app')
    // Git lists it when asked for "feat".
    push('origin', 'feat/search')
    const front = { site: 'GitHub', url: 'https://github.com/me/app', showsBranch: false }
    expect(await findRepository(folder, 'feat')).toEqual(front)
    expect(await findRepository(folder, null)).toEqual(front)
  })

  it('prefers origin, unless only another remote has the branch', async () => {
    git('remote', 'add', 'fork', 'https://github.com/other/app')
    git('remote', 'add', 'origin', 'https://github.com/me/app')
    push('fork', 'main')
    push('fork', 'theirs')
    push('origin', 'main')
    expect((await findRepository(folder, 'main'))?.url).toBe('https://github.com/me/app/tree/main')
    expect((await findRepository(folder, 'theirs'))?.url).toBe('https://github.com/other/app/tree/theirs')
    expect((await findRepository(folder, 'new'))?.url).toBe('https://github.com/me/app')
  })

  it('uses another remote only for its branch if origin is on an unknown site', async () => {
    git('remote', 'add', 'origin', 'https://example.com/me/app')
    git('remote', 'add', 'upstream', 'https://github.com/other/app')
    push('origin', 'mine')
    push('upstream', 'main')
    expect(await findRepository(folder, 'mine')).toBeNull()
    expect(await findRepository(folder, null)).toBeNull()
    expect((await findRepository(folder, 'main'))?.url).toBe('https://github.com/other/app/tree/main')
  })

  it('finds the front page of another remote without an origin', async () => {
    git('remote', 'add', 'upstream', 'https://github.com/other/app')
    expect((await findRepository(folder, 'mine'))?.url).toBe('https://github.com/other/app')
  })

  it('finds nothing without a remote on a known site, a repository or a folder', async () => {
    expect(await findRepository(folder, 'main')).toBeNull()
    git('remote', 'add', 'origin', 'https://example.com/me/app')
    expect(await findRepository(folder, 'main')).toBeNull()
    expect(await findRepository(join(folder, 'gone'), 'main')).toBeNull()
  })
})
