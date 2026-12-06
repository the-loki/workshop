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

export async function currentBranch(repo: string): Promise<string> {
  return sh('git', ['-C', repo, 'rev-parse', '--abbrev-ref', 'HEAD'])
}
