// Thin wrappers over git.
import { execFile } from 'node:child_process'

export function sh(cmd: string, args: string[], cwd?: string, timeoutMs = 120_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { cwd, timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new Error(`${cmd} ${args.join(' ')}: ${stderr.trim() || err.message}`))
      else resolve(stdout.trim())
    })
  })
}

export async function addWorktree(repo: string, path: string, branch: string, base: string): Promise<void> {
  await sh('git', ['-C', repo, 'worktree', 'add', '-b', branch, path, base])
}

export async function removeWorktree(repo: string, path: string, branch: string): Promise<void> {
  await sh('git', ['-C', repo, 'worktree', 'remove', '--force', path]).catch(() => {})
  await sh('git', ['-C', repo, 'branch', '-D', branch]).catch(() => {})
}

export async function commitsAhead(worktree: string, base: string): Promise<number> {
  return Number(await sh('git', ['-C', worktree, 'rev-list', '--count', `${base}..HEAD`]))
}

export async function isDirty(worktree: string): Promise<boolean> {
  return (await sh('git', ['-C', worktree, 'status', '--porcelain'])) !== ''
}

/** owner/repo inferred from the origin remote. */
export async function githubSlug(repo: string): Promise<string | undefined> {
  const url = await sh('git', ['-C', repo, 'remote', 'get-url', 'origin']).catch(() => '')
  return url.match(/github\.com[:/]([^/]+\/[^/]+?)(?:\.git)?$/)?.[1]
}

/** The checked-out branch; works in a repository with no commits yet. */
export async function currentBranch(repo: string): Promise<string> {
  return sh('git', ['-C', repo, 'symbolic-ref', '--short', 'HEAD']).catch(() => 'main')
}

/**
 * Makes sure the base branch has a commit to branch worktrees from. In a repository with no commits at all,
 * creates an empty root commit on it with plumbing only: the working tree and the index are not touched.
 * Returns true when it created that commit.
 */
export async function ensureBaseCommit(repo: string, base: string): Promise<boolean> {
  const exists = await sh('git', [
    '-C',
    repo,
    'rev-parse',
    '--verify',
    '--quiet',
    `refs/heads/${base}^{commit}`,
  ])
    .then(() => true)
    .catch(() => false)
  if (exists) return false
  const anyCommit = await sh('git', ['-C', repo, 'rev-list', '-n', '1', '--all']).catch(() => '')
  if (anyCommit) throw new Error(`base branch ${base} does not exist in ${repo}`)
  const emptyTree = await sh('git', ['-C', repo, 'hash-object', '-t', 'tree', '/dev/null'])
  const commit = await sh('git', ['-C', repo, 'commit-tree', emptyTree, '-m', 'chore: initial commit'])
  // The empty old value makes this fail rather than overwrite if the branch appeared meanwhile.
  await sh('git', ['-C', repo, 'update-ref', `refs/heads/${base}`, commit, ''])
  return true
}
