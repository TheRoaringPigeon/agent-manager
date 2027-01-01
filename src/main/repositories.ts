import { execFile } from 'node:child_process'
import { dirname } from 'node:path'
import { promisify } from 'node:util'

export interface RepositoryPage {
  /** The name of the site, such as GitHub. */
  site: string
  url: string
  /** False if it is the front page, because Git knows of no copy of the branch there. */
  showsBranch: boolean
}

/** Finds the web page of a folder's repository. Null if there is none on a site we know. */
export type FindRepository = (folder: string, branch: string | null) => Promise<RepositoryPage | null>

/** To support another site, add it here. `branch` is what comes between the repository's address and the branch. */
const SITES: Readonly<Record<string, { name: string; branch: string; nested?: boolean }>> = {
  'github.com': { name: 'GitHub', branch: '/tree/' },
  // Projects can be in groups within groups.
  'gitlab.com': { name: 'GitLab', branch: '/-/tree/', nested: true },
  'bitbucket.org': { name: 'Bitbucket', branch: '/branch/' }
}

const run = promisify(execFile)

async function git(folder: string, ...args: string[]): Promise<string[]> {
  const { stdout } = await run('git', ['-C', folder, ...args], {
    // Windows looks for programs in the current folder first, so that must not be the project's.
    cwd: dirname(process.execPath), timeout: 10_000, windowsHide: true
  })
  return stdout.split('\n').filter(Boolean)
}

/**
 * The site and front page that a remote's address belongs to. Built anew from checked parts, because the address comes
 * from the project, can hold a password, and ends up in the browser.
 */
export function parseRemote(remote: string): { host: string; url: string } | null {
  // Such as https://github.com/me/app.git and ssh://git@github.com:22/me/app.git, or git@github.com:me/app.git.
  const found = /^(?:https?|ssh|git):\/\/(?:[^/]*@)?([^/:@]+)(?::\d+)?\/(.+)$/i.exec(remote) ?? /^(?:[^/:@]+@)?([^/:@]+):(.+)$/.exec(remote)
  if (!found) return null
  // ssh.github.com and altssh.gitlab.com are for networks that block the usual port.
  const host = found[1]!.toLowerCase().replace(/^(www|ssh|altssh)\./, '')
  const site = Object.hasOwn(SITES, host) ? SITES[host]! : null
  // Only one slash at the end, because looking for more freezes the app on an address full of slashes.
  const parts = found[2]!.replace(/^\/+|\/$/g, '').replace(/\.git$/i, '').split('/')
  if (!site || parts.length < 2 || (parts.length > 2 && !site.nested)) return null
  if (!parts.every((part) => /^[\w.-]+$/.test(part) && !/^\.+$/.test(part))) return null
  return { host, url: `https://${host}/${parts.join('/')}` }
}

/** Asks only Git's own records on this computer, so a branch pushed or deleted elsewhere is known after the next fetch. */
export const findRepository: FindRepository = async (folder, branch) => {
  try {
    const lines = await git(folder, 'remote', '-v')
    const remotes = lines.flatMap((line) => {
      const [, name, address] = /^(\S+)\t(.+?) \(fetch\)/.exec(line) ?? []
      const page = address && parseRemote(address)
      return name && page ? [{ name, ...page }] : []
    })
    // Where the user's own work usually goes. The others stay in Git's order.
    remotes.sort((a, b) => Number(b.name === 'origin') - Number(a.name === 'origin'))
    if (!remotes[0]) return null
    const refs = remotes.map(({ name }) => `refs/remotes/${name}/${branch}`)
    // Git also lists what is below a name, such as feat/search for feat.
    const pushed = branch ? await git(folder, 'for-each-ref', '--format=%(refname)', ...refs) : []
    // Not the branch's upstream, which for a new branch is often the one it started from.
    const index = refs.findIndex((ref) => pushed.includes(ref))
    // The project is on another site, so another remote's front page could be another project's.
    if (index < 0 && remotes[0].name !== 'origin' && lines.some((line) => line.startsWith('origin\t'))) return null
    const { host, url } = remotes[Math.max(index, 0)]!
    const { name, branch: between } = SITES[host]!
    return branch && index >= 0
      ? { site: name, url: url + between + branch.split('/').map(encodeURIComponent).join('/'), showsBranch: true }
      : { site: name, url, showsBranch: false }
  } catch {
    // Not a repository, the folder is gone, or Git is not installed.
    return null
  }
}
