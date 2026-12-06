// HTTP API and server-sent events. Everything below a project is scoped to that project.
import { randomUUID } from 'node:crypto'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { AgentId, Project, RoleId, ServerEvent, Settings, StageId } from '@factory/shared'
import { LOCALES, ROLE_IDS, STAGE_ORDER } from '@factory/shared'
import { Hono } from 'hono'
import { streamSSE } from 'hono/streaming'
import { AGENTS, detectAgents } from './agents.ts'
import type { Engine } from './engine.ts'
import { currentBranch, githubSlug, removeWorktree } from './git.ts'
import { issueWithComments, listIssues } from './github.ts'
import type { TerminalDriver } from './hc.ts'
import { STAGES } from './pipeline.ts'
import type { Store } from './store.ts'

function checkRoles(roles: unknown): Partial<Record<RoleId, AgentId>> {
  const out: Partial<Record<RoleId, AgentId>> = {}
  for (const [role, agent] of Object.entries((roles ?? {}) as Record<string, string>)) {
    if (!ROLE_IDS.includes(role as RoleId) || !(agent in AGENTS))
      throw new Error(`invalid role mapping ${role}=${agent}`)
    out[role as RoleId] = agent as AgentId
  }
  return out
}

function checkCount(name: string, v: unknown): number {
  if (!Number.isInteger(v) || (v as number) < 0) throw new Error(`${name} must be a non-negative integer`)
  return v as number
}

export function createApi(store: Store, engine: Engine, driver: TerminalDriver, skillsDir: string): Hono {
  const api = new Hono()
  const changed = () => {
    store.save()
    store.emit({ type: 'state' })
  }

  api.onError((err, c) => c.json({ error: err.message }, 400))

  api.get('/meta', async (c) =>
    c.json({
      agents: await detectAgents(c.req.query('refresh') === '1'),
      stages: STAGE_ORDER.map((id) => STAGES[id]),
      home: store.home,
      skillsDir,
    }),
  )

  api.get('/state', (c) => c.json(store.state))

  api.put('/settings', async (c) => {
    const body = (await c.req.json()) as Partial<Settings>
    const s = store.state.settings
    if (body.roles) Object.assign(s.roles, checkRoles(body.roles))
    for (const key of ['maxConcurrentRuns', 'maxWayfinderSessions', 'maxReworks', 'stageTimeoutMin'] as const)
      if (body[key] !== undefined) s[key] = checkCount(key, body[key])
    if (body.autoTrust !== undefined) s.autoTrust = Boolean(body.autoTrust)
    if (body.agentLanguage !== undefined) {
      if (!LOCALES.includes(body.agentLanguage)) throw new Error('unsupported language')
      s.agentLanguage = body.agentLanguage
    }
    changed()
    engine.kick()
    return c.json(s)
  })

  api.post('/projects', async (c) => {
    const body = (await c.req.json()) as Partial<Project>
    const repoPath = body.repoPath?.trim().replace(/\/$/, '')
    if (!repoPath || !existsSync(join(repoPath, '.git'))) throw new Error('repoPath must be a git repository')
    const project: Project = {
      id: randomUUID().slice(0, 8),
      name: body.name?.trim() || repoPath.split('/').at(-1) || 'project',
      repoPath,
      baseBranch: body.baseBranch?.trim() || (await currentBranch(repoPath)),
      github: body.github?.trim() || (await githubSlug(repoPath)),
      tracker: body.tracker === 'github' ? 'github' : 'local',
      autoPR: body.autoPR ?? false,
      intake: body.intake ?? { enabled: false, label: 'factory' },
      roles: checkRoles(body.roles),
      maxConcurrentRuns:
        body.maxConcurrentRuns === undefined
          ? undefined
          : checkCount('maxConcurrentRuns', body.maxConcurrentRuns),
    }
    store.state.projects.push(project)
    changed()
    return c.json(project)
  })

  api.put('/projects/:id', async (c) => {
    const p = store.project(c.req.param('id'))
    if (!p) return c.json({ error: 'project not found' }, 404)
    const body = (await c.req.json()) as Partial<Project>
    if (body.name !== undefined) p.name = body.name.trim() || p.name
    if (body.baseBranch !== undefined) p.baseBranch = body.baseBranch.trim() || p.baseBranch
    if (body.github !== undefined) p.github = body.github.trim() || undefined
    if (body.tracker !== undefined) p.tracker = body.tracker === 'github' ? 'github' : 'local'
    if (body.autoPR !== undefined) p.autoPR = Boolean(body.autoPR)
    if (body.intake !== undefined)
      p.intake = { enabled: Boolean(body.intake.enabled), label: body.intake.label?.trim() || 'factory' }
    if (body.roles !== undefined) p.roles = checkRoles(body.roles)
    if (body.maxConcurrentRuns !== undefined)
      p.maxConcurrentRuns =
        body.maxConcurrentRuns === null ? undefined : checkCount('maxConcurrentRuns', body.maxConcurrentRuns)
    changed()
    engine.kick()
    return c.json(p)
  })

  /** Unregisters a project. Its runs and worktrees stay on disk; nothing in the repository is touched. */
  api.delete('/projects/:id', (c) => {
    const id = c.req.param('id')
    if (store.state.runs.some((r) => r.projectId === id && engine.isActive(r.id)))
      throw new Error('the project has active runs; cancel them first')
    store.state.projects = store.state.projects.filter((p) => p.id !== id)
    store.state.runs = store.state.runs.filter((r) => r.projectId !== id)
    changed()
    return c.json({ ok: true })
  })

  api.get('/projects/:id/issues', async (c) => {
    const p = store.project(c.req.param('id'))
    if (!p?.github) throw new Error('the project has no GitHub repository')
    const issues = await listIssues(p.github, c.req.query('label') || undefined)
    return c.json(
      issues.map((i) => ({
        ...i,
        runId: store.state.runs.find((r) => r.projectId === p.id && r.input.issue?.number === i.number)?.id,
      })),
    )
  })

  api.post('/projects/:id/runs', async (c) => {
    const project = store.project(c.req.param('id'))
    if (!project) throw new Error('project not found')
    const body = (await c.req.json()) as {
      title?: string
      request?: string
      issueNumber?: number
      startStage?: StageId
      roles?: Partial<Record<RoleId, AgentId>>
    }
    if (body.startStage && !STAGE_ORDER.includes(body.startStage)) throw new Error('invalid start stage')
    const roles = checkRoles(body.roles)
    if (body.issueNumber) {
      if (!project.github) throw new Error('the project has no GitHub repository')
      const { ref, comments } = await issueWithComments(project.github, body.issueNumber)
      return c.json(
        engine.createRun({
          project,
          input: {
            title: body.title?.trim() || ref.title,
            request: `${ref.body}${comments ? `\n\n## Comments\n\n${comments}` : ''}`,
            issue: ref,
          },
          startStage: body.startStage,
          roles,
        }),
      )
    }
    const request = body.request?.trim()
    if (!request) throw new Error('the request is empty')
    return c.json(
      engine.createRun({
        project,
        input: { title: body.title?.trim() || request.split('\n')[0].slice(0, 80), request },
        startStage: body.startStage,
        roles,
      }),
    )
  })

  api.post('/runs/:id/cancel', (c) => {
    engine.cancel(c.req.param('id'))
    return c.json({ ok: true })
  })

  api.post('/runs/:id/retry', (c) => {
    engine.retry(c.req.param('id'))
    return c.json({ ok: true })
  })

  /** Deletes a run with its worktree, branch, terminals and folder. */
  api.delete('/runs/:id', async (c) => {
    const run = store.run(c.req.param('id'))
    if (!run) return c.json({ error: 'run not found' }, 404)
    if (engine.isActive(run.id)) throw new Error('the run is active; cancel it first')
    for (const s of run.sessions) {
      if (!s.terminal) continue
      await driver.kill(s.terminal)
      await driver.remove(s.terminal)
    }
    const project = store.project(run.projectId)
    if (project) await removeWorktree(project.repoPath, run.worktree, run.branch)
    rmSync(run.dir, { recursive: true, force: true })
    store.state.runs = store.state.runs.filter((r) => r.id !== run.id)
    store.save()
    store.emit({ type: 'run-removed', id: run.id, projectId: run.projectId })
    return c.json({ ok: true })
  })

  /** A session's terminal screen: live from hc while it runs, the saved transcript afterwards. */
  api.get('/runs/:id/sessions/:seq/screen', async (c) => {
    const s = store.run(c.req.param('id'))?.sessions.find((x) => x.seq === Number(c.req.param('seq')))
    if (!s) return c.json({ error: 'session not found' }, 404)
    if (s.terminal && !s.endedAt) {
      const text = await driver
        .read(s.terminal, 300)
        .catch((e: Error) => `(could not read the terminal: ${e.message})`)
      return c.json({ live: true, text })
    }
    const file = join(s.dir, 'transcript.txt')
    return c.json({ live: false, text: existsSync(file) ? readFileSync(file, 'utf8') : '' })
  })

  api.get('/runs/:id/sessions/:seq/file/:name', (c) => {
    const s = store.run(c.req.param('id'))?.sessions.find((x) => x.seq === Number(c.req.param('seq')))
    const name = c.req.param('name')
    if (!s || !['brief', 'result'].includes(name)) return c.json({ error: 'file not found' }, 404)
    const file = join(s.dir, `${name}.md`)
    return c.json({ text: existsSync(file) ? readFileSync(file, 'utf8') : '' })
  })

  api.post('/runs/:id/send', async (c) => {
    const run = store.run(c.req.param('id'))
    const terminal = run && engine.currentTerminal(run)
    if (!terminal) throw new Error('no terminal right now')
    const { text, keys } = (await c.req.json()) as { text?: string; keys?: string[] }
    if (keys?.length) await driver.keys(terminal, keys)
    else if (text?.trim()) await driver.send(terminal, text)
    return c.json({ ok: true })
  })

  api.get('/events', (c) =>
    streamSSE(c, async (stream) => {
      const onEvent = (e: ServerEvent) => {
        stream.writeSSE({ data: JSON.stringify(e) }).catch(() => {})
      }
      store.events.on('event', onEvent)
      stream.onAbort(() => {
        store.events.off('event', onEvent)
      })
      while (!stream.aborted) {
        await stream.sleep(25_000)
        await stream.writeSSE({ event: 'ping', data: '' }).catch(() => {})
      }
    }),
  )

  return api
}
