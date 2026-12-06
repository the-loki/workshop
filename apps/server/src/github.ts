// GitHub through the gh CLI: read issues; open a PR when a project enables it.
import type { GithubIssue, IssueRef } from '@factory/shared'
import { sh } from './git.ts'

interface RawIssue {
  number: number
  title: string
  url: string
  body: string
  labels: { name: string }[]
  author: { login: string }
  updatedAt: string
}

export async function listIssues(repo: string, label?: string): Promise<GithubIssue[]> {
  const args = ['issue', 'list', '-R', repo, '--state', 'open', '--limit', '100']
  if (label) args.push('--label', label)
  args.push('--json', 'number,title,url,body,labels,author,updatedAt')
  const raw = JSON.parse(await sh('gh', args)) as RawIssue[]
  return raw.map((i) => ({
    number: i.number,
    title: i.title,
    url: i.url,
    body: i.body,
    labels: i.labels.map((l) => l.name),
    author: i.author.login,
    updatedAt: i.updatedAt,
  }))
}

/** Full issue body and comments, written into the run's input.md. */
export async function issueWithComments(
  repo: string,
  n: number,
): Promise<{ ref: IssueRef; comments: string }> {
  const raw = JSON.parse(
    await sh('gh', [
      'issue',
      'view',
      String(n),
      '-R',
      repo,
      '--json',
      'number,title,url,body,labels,comments',
    ]),
  ) as RawIssue & { comments: { author: { login: string }; body: string; createdAt: string }[] }
  return {
    ref: {
      number: raw.number,
      title: raw.title,
      url: raw.url,
      body: raw.body,
      labels: raw.labels.map((l) => l.name),
    },
    comments: raw.comments.map((c) => `### ${c.author.login} (${c.createdAt})\n\n${c.body}`).join('\n\n'),
  }
}

export async function openPullRequest(opts: {
  repo: string
  cwd: string
  branch: string
  base: string
  title: string
  body: string
}): Promise<string> {
  await sh('git', ['-C', opts.cwd, 'push', '-u', 'origin', opts.branch])
  return sh(
    'gh',
    [
      'pr',
      'create',
      '-R',
      opts.repo,
      '--head',
      opts.branch,
      '--base',
      opts.base,
      '--title',
      opts.title,
      '--body',
      opts.body,
    ],
    opts.cwd,
  )
}
