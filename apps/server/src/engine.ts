// Pipeline engine: per-project queues, stages in fixed order, the rework loop,
// and minding each agent session in its herdr-core terminal.
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { AgentId, Msg, MsgKey, Project, RoleId, Run, RunInput, Session, StageId } from '@factory/shared'
import { msg, STAGE_ORDER } from '@factory/shared'
import { AGENTS } from './agents.ts'
import * as gitOps from './git.ts'
import { openPullRequest } from './github.ts'
import type { TerminalDriver } from './hc.ts'
import { FAILING_VERDICTS, parseVerdict, resultPathOf, STAGES } from './pipeline.ts'
import { buildBrief, firstMessage, nudgeMessage } from './prompts.ts'
import type { Store } from './store.ts'

export interface EngineDeps {
  store: Store
  driver: TerminalDriver
  skillsDir: string
  /** Polling interval of the session watcher. */
  pollMs?: number
  /** How long a freshly started agent may sit idle before that counts as a finished turn. */
  startupGraceMs?: number
  /** How long after a turn ends without a result file before a reminder is sent. */
  idleGraceMs?: number
  git?: Pick<typeof gitOps, 'addWorktree' | 'commitsAhead' | 'isDirty' | 'ensureBaseCommit'>
  openPR?: typeof openPullRequest
}

const MAX_NUDGES = 2
/** hc can fail transiently (`unavailable`); only this many failed polls in a row end a session. */
const MAX_POLL_FAILURES = 30

class Cancelled extends Error {}

/** A failure that carries a localizable message. */
class StageError extends Error {
  readonly msg: Msg
  constructor(key: MsgKey, params?: Msg['params']) {
    super(key)
    this.msg = msg(key, params)
  }
}

function toMsg(err: unknown): Msg {
  if (err instanceof StageError) return err.msg
  return msg('raw', { text: err instanceof Error ? err.message : String(err) })
}

/** Where a project's runs and worktrees live; projects never share folders. */
export function projectHome(home: string, projectId: string): string {
  return join(home, 'projects', projectId)
}

export class Engine {
  /** Active runs, keyed by run id; each project counts only its own. */
  private readonly active = new Map<string, { ctl: AbortController; projectId: string }>()
  private readonly store: Store
  private readonly driver: TerminalDriver
  private readonly pollMs: number
  private readonly startupGraceMs: number
  private readonly idleGraceMs: number
  private readonly git: NonNullable<EngineDeps['git']>
  private readonly openPR: NonNullable<EngineDeps['openPR']>
  private readonly skillsDir: string

  constructor(deps: EngineDeps) {
    this.store = deps.store
    this.driver = deps.driver
    this.skillsDir = deps.skillsDir
    this.pollMs = deps.pollMs ?? 2500
    this.startupGraceMs = deps.startupGraceMs ?? 90_000
    this.idleGraceMs = deps.idleGraceMs ?? 12_000
    this.git = deps.git ?? gitOps
    this.openPR = deps.openPR ?? openPullRequest
  }

  /** On startup: runs left unfinished last time are marked interrupted and can be retried. */
  recover(): void {
    for (const run of this.store.state.runs) {
      if (run.status === 'running' || run.status === 'needs_human') {
        run.status = 'failed'
        run.error = msg('interrupted')
        for (const s of run.sessions)
          if (s.status === 'running' || s.status === 'needs_human') s.status = 'failed'
        for (const st of run.stages)
          if (st.status === 'running' || st.status === 'needs_human') st.status = 'failed'
        this.store.touchRun(run)
      }
    }
    this.kick()
  }

  /** The role → agent mapping a new run of this project gets. */
  rolesFor(project: Project, overrides?: Partial<Record<RoleId, AgentId>>): Record<RoleId, AgentId> {
    return { ...this.store.state.settings.roles, ...project.roles, ...overrides }
  }

  createRun(opts: {
    project: Project
    input: RunInput
    startStage?: StageId
    roles?: Partial<Record<RoleId, AgentId>>
  }): Run {
    const id = randomUUID().replaceAll('-', '').slice(0, 10)
    const startStage =
      opts.startStage ?? (opts.input.issue?.labels.includes('ready-for-agent') ? 'implement' : 'wayfinder')
    const startIdx = STAGE_ORDER.indexOf(startStage)
    const home = projectHome(this.store.home, opts.project.id)
    const run: Run = {
      id,
      projectId: opts.project.id,
      title: opts.input.title,
      input: opts.input,
      startStage,
      roles: this.rolesFor(opts.project, opts.roles),
      status: 'queued',
      stages: STAGE_ORDER.map((s, i) => ({ id: s, status: i < startIdx ? 'skipped' : 'pending' })),
      sessions: [],
      reworks: 0,
      branch: `factory/${id}`,
      worktree: join(home, 'worktrees', id),
      dir: join(home, 'runs', id),
      log: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    }
    this.store.state.runs.unshift(run)
    this.log(run, 'info', 'created', { stage: startStage })
    this.kick()
    return run
  }

  cancel(id: string): void {
    const run = this.store.run(id)
    if (!run) return
    const entry = this.active.get(id)
    if (entry) entry.ctl.abort()
    else if (run.status === 'queued') {
      run.status = 'cancelled'
      this.log(run, 'warn', 'cancelled')
    }
  }

  /** Resume from the failed or cancelled stage. Terminals kept from failed sessions are closed first. */
  retry(id: string): void {
    const run = this.store.run(id)
    if (!run || this.active.has(id) || run.status === 'succeeded' || run.status === 'queued') return
    for (const s of run.sessions) {
      if (s.terminal && s.status !== 'ok') {
        const t = s.terminal
        void this.driver.kill(t).then(() => this.driver.remove(t))
      }
    }
    for (const st of run.stages) if (st.status !== 'passed' && st.status !== 'skipped') st.status = 'pending'
    run.status = 'queued'
    run.error = undefined
    this.log(run, 'info', 'requeued')
    this.kick()
  }

  isActive(id: string): boolean {
    return this.active.has(id)
  }

  /** Terminal of the current (or latest) session, for the screen view and sending input. */
  currentTerminal(run: Run): string | undefined {
    return run.sessions.at(-1)?.terminal
  }

  /** Start queued runs, filling each project's own slots independently. */
  kick(): void {
    const defaults = this.store.state.settings.maxConcurrentRuns
    const queued = this.store.state.runs.filter((r) => r.status === 'queued').reverse()
    for (const run of queued) {
      const project = this.store.project(run.projectId)
      if (!project) continue
      const busy = [...this.active.values()].filter((a) => a.projectId === project.id).length
      if (busy >= (project.maxConcurrentRuns ?? defaults)) continue
      const ctl = new AbortController()
      this.active.set(run.id, { ctl, projectId: project.id })
      this.execute(run, project, ctl.signal)
        .catch((err: unknown) => {
          if (err instanceof Cancelled) {
            run.status = 'cancelled'
            for (const st of run.stages)
              if (st.status === 'running' || st.status === 'needs_human') st.status = 'failed'
            this.log(run, 'warn', 'cancelled')
          } else {
            run.status = 'failed'
            run.error = toMsg(err)
            run.log.push({ at: Date.now(), level: 'error', msg: run.error })
          }
        })
        .finally(() => {
          this.active.delete(run.id)
          this.store.touchRun(run)
          this.kick()
        })
    }
  }

  private async execute(run: Run, project: Project, signal: AbortSignal): Promise<void> {
    run.status = 'running'
    this.prepare(run, project)
    if (!existsSync(run.worktree)) {
      if (await this.git.ensureBaseCommit(project.repoPath, project.baseBranch))
        this.log(run, 'info', 'initialCommit', { branch: project.baseBranch })
      await this.git.addWorktree(project.repoPath, run.worktree, run.branch, project.baseBranch)
      this.log(run, 'info', 'worktreeReady', { path: run.worktree, branch: run.branch })
    }
    const settings = this.store.state.settings

    for (;;) {
      const st = run.stages.find((s) => s.status !== 'passed' && s.status !== 'skipped')
      if (!st) break
      if (signal.aborted) throw new Cancelled()

      if (st.id === 'deliver') {
        st.status = 'running'
        this.store.touchRun(run)
        await this.deliver(run, project)
        st.status = 'passed'
        st.verdict = 'DONE'
        continue
      }

      const wfDone = run.sessions.filter((s) => s.stage === 'wayfinder' && s.status === 'ok').length
      const session = await this.runSession(run, project, st.id, signal, {
        wayfinderMode: wfDone === 0 ? 'chart' : 'work',
        lastWayfinderSession: wfDone + 1 >= settings.maxWayfinderSessions,
      })
      if (session.status !== 'ok' || !session.verdict) {
        st.status = 'failed'
        throw new StageError('stageFailed', { stage: st.id, reason: session.note ?? msg('noVerdict') })
      }
      st.verdict = session.verdict

      if (st.id === 'wayfinder' && session.verdict === 'OPEN') {
        if (wfDone + 1 < settings.maxWayfinderSessions) {
          st.status = 'pending'
          this.log(run, 'info', 'wayfinderOpen')
          continue
        }
        this.log(run, 'warn', 'wayfinderExhausted')
      } else if (session.verdict === 'BLOCKED') {
        st.status = 'failed'
        throw new StageError('stageBlocked', { stage: st.id, path: resultPathOf(session) })
      } else if (FAILING_VERDICTS.has(session.verdict)) {
        if (run.reworks >= settings.maxReworks) {
          st.status = 'failed'
          throw new StageError('reworkExhausted', { stage: st.id, n: run.reworks })
        }
        run.reworks++
        for (const s of run.stages) if (['implement', 'test', 'review'].includes(s.id)) s.status = 'pending'
        this.log(run, 'warn', 'reworkStart', { stage: st.id, verdict: session.verdict, n: run.reworks })
        continue
      }
      st.status = 'passed'
      this.store.touchRun(run)
    }
    run.status = 'succeeded'
    this.log(run, 'info', 'pipelineDone')
  }

  private prepare(run: Run, project: Project): void {
    mkdirSync(join(run.dir, 'sessions'), { recursive: true })
    if (project.tracker === 'local') mkdirSync(join(run.dir, 'tracker', 'tickets'), { recursive: true })
    const { input } = run
    const issue = input.issue
      ? `\n\nSource: GitHub issue #${input.issue.number} ${input.issue.url}\nLabels: ${input.issue.labels.join(', ') || '-'}`
      : ''
    writeFileSync(join(run.dir, 'input.md'), `# ${input.title}${issue}\n\n${input.request}\n`)
  }

  private async runSession(
    run: Run,
    project: Project,
    stage: StageId,
    signal: AbortSignal,
    opts: { wayfinderMode: 'chart' | 'work'; lastWayfinderSession: boolean },
  ): Promise<Session> {
    const def = STAGES[stage]
    if (!def.role || !def.skill) throw new Error(`stage ${stage} has no agent`)
    const locale = this.store.state.settings.agentLanguage
    const agentId = run.roles[def.role]
    const agent = AGENTS[agentId]
    const seq = run.sessions.length + 1
    const dir = join(run.dir, 'sessions', `${String(seq).padStart(2, '0')}-${stage}`)
    mkdirSync(dir, { recursive: true })
    const session: Session = {
      id: randomUUID(),
      seq,
      stage,
      role: def.role,
      agent: agentId,
      // Run ids are unique across projects, so terminal names never collide.
      terminalName: `f-${run.id}-${seq}-${stage}`,
      dir,
      startedAt: Date.now(),
      status: 'running',
    }
    const prior = run.sessions.filter((s) => s.status === 'ok')
    const last = run.sessions.at(-1)
    const feedbackPath =
      stage === 'implement' && last?.verdict && FAILING_VERDICTS.has(last.verdict)
        ? resultPathOf(last)
        : undefined
    run.sessions.push(session)
    const st = run.stages.find((s) => s.id === stage)
    if (st) st.status = 'running'

    const resultPath = resultPathOf(session)
    const briefPath = join(dir, 'brief.md')
    writeFileSync(
      briefPath,
      buildBrief(locale, {
        run,
        project,
        stage,
        session,
        resultPath,
        skillsDir: this.skillsDir,
        prior,
        feedbackPath,
        ...opts,
      }),
    )
    const prompt = firstMessage(locale, stage, agent.skillRef(def.skill), briefPath, resultPath)
    try {
      session.terminal = await this.driver.run({
        name: session.terminalName,
        cwd: run.worktree,
        argv: agent.argv({ prompt, stage, briefPath, resultPath, runDir: run.dir }),
        labels: { 'factory.project': project.id, 'factory.run': run.id, 'factory.stage': stage },
      })
    } catch (err) {
      session.status = 'failed'
      session.endedAt = Date.now()
      session.note = toMsg(err)
      return session
    }
    this.log(run, 'info', 'sessionStart', { stage, agent: agent.label, terminal: session.terminal })

    try {
      await this.watch(run, session, signal)
    } catch (err) {
      session.status = err instanceof Cancelled ? 'cancelled' : 'failed'
      session.note = toMsg(err)
      // Only a cancel ends the agent. A failed session keeps its terminal so a person can look or take over.
      if (err instanceof Cancelled) {
        await this.driver.kill(session.terminal)
        throw err
      }
    } finally {
      session.endedAt = Date.now()
      const text = await this.driver.read(session.terminal, 5000).catch(() => '')
      writeFileSync(join(dir, 'transcript.txt'), text)
    }
    if (session.status === 'ok') {
      await this.driver.kill(session.terminal)
      await this.driver.remove(session.terminal)
      this.log(run, 'info', 'sessionVerdict', { stage, verdict: session.verdict ?? '' })
    } else {
      this.log(run, 'error', 'sessionFailed', {
        stage,
        reason: session.note ?? msg('noVerdict'),
        terminal: session.terminal,
      })
    }
    this.store.touchRun(run)
    return session
  }

  /** Mind one session until it writes a result, fails or times out. */
  private async watch(run: Run, session: Session, signal: AbortSignal): Promise<void> {
    const address = session.terminal as string
    const settings = this.store.state.settings
    const agent = AGENTS[session.agent]
    const resultPath = resultPathOf(session)
    const started = Date.now()
    let deadline = started + settings.stageTimeoutMin * 60_000
    let sawWorking = false
    let trustHandled = false
    let idleSince: number | undefined
    let quietUntil = 0
    let nudges = 0
    let blockedSince: number | undefined
    let pollFailures = 0

    const setHuman = (on: boolean) => {
      const st = run.stages.find((s) => s.id === session.stage)
      session.status = on ? 'needs_human' : 'running'
      if (st) st.status = on ? 'needs_human' : 'running'
      run.status = on ? 'needs_human' : 'running'
      if (on) this.log(run, 'warn', 'needsHuman', { terminal: address })
      else this.log(run, 'info', 'resumed')
    }

    for (;;) {
      await sleep(this.pollMs, signal)
      const now = Date.now()
      let info: Awaited<ReturnType<TerminalDriver['get']>>
      try {
        info = await this.driver.get(address)
        pollFailures = 0
      } catch (err) {
        if (++pollFailures >= MAX_POLL_FAILURES) throw err
        continue
      }
      if (!info) throw new StageError('terminalGone', { terminal: address })
      const status = info.status

      if (status === 'working') {
        sawWorking = true
        idleSince = undefined
      }
      if (blockedSince !== undefined && status !== 'blocked') {
        deadline += now - blockedSince
        blockedSince = undefined
        setHuman(false)
      }

      if (existsSync(resultPath) && status !== 'working') {
        const verdict = parseVerdict(session.stage, readFileSync(resultPath, 'utf8'))
        if (verdict) {
          session.status = 'ok'
          session.verdict = verdict
          return
        }
        if (info.state === 'finished') throw new StageError('invalidStatus')
      }
      if (info.state === 'finished') throw new StageError('agentExited', { code: info.exitCode ?? '-' })

      // The folder-trust prompt comes before any work. Codex shows it without reporting `blocked`,
      // so look at the screen whenever the agent has not started working yet.
      if (
        settings.autoTrust &&
        !trustHandled &&
        !sawWorking &&
        agent.trustKeys.length > 0 &&
        status !== 'working'
      ) {
        const screen = await this.driver.read(address, 0)
        if (/trust/i.test(screen)) {
          trustHandled = true
          await this.driver.keys(address, agent.trustKeys)
          this.log(run, 'info', 'trustAccepted', { agent: agent.label })
          continue
        }
      }

      if (status === 'blocked') {
        if (blockedSince === undefined) {
          blockedSince = now
          setHuman(true)
        }
        continue
      }

      if (now > deadline) {
        await this.driver.interrupt(address).catch(() => {})
        throw new StageError('timeout', { min: settings.stageTimeoutMin })
      }

      if (status === 'idle' || status === 'done') {
        if (!sawWorking && now - started < this.startupGraceMs) continue
        if (now < quietUntil) continue
        idleSince ??= now
        if (now - idleSince < this.idleGraceMs) continue
        if (nudges >= MAX_NUDGES) throw new StageError('nudgeExhausted', { n: MAX_NUDGES })
        nudges++
        await this.driver.send(address, nudgeMessage(settings.agentLanguage, resultPath))
        this.log(run, 'warn', 'nudged', { n: nudges })
        idleSince = undefined
        quietUntil = now + this.idleGraceMs
      }
    }
  }

  private async deliver(run: Run, project: Project): Promise<void> {
    if (await this.git.isDirty(run.worktree)) this.log(run, 'warn', 'dirtyWorktree')
    const ahead = await this.git.commitsAhead(run.worktree, project.baseBranch)
    if (ahead === 0) {
      this.log(run, 'warn', 'noNewCommits', { branch: run.branch, base: project.baseBranch })
      return
    }
    if (project.autoPR && project.github) {
      const closes = run.input.issue ? `\n\nCloses #${run.input.issue.number}` : ''
      const sessions = run.sessions
        .filter((s) => s.status === 'ok')
        .map((s) => `- ${s.stage}: ${AGENTS[s.agent].label}, ${s.verdict}`)
        .join('\n')
      run.prUrl = await this.openPR({
        repo: project.github,
        cwd: run.worktree,
        branch: run.branch,
        base: project.baseBranch,
        title: run.title,
        body: `Produced by the software-factory pipeline.\n\n${sessions}${closes}`,
      })
      this.log(run, 'info', 'prOpened', { url: run.prUrl })
    } else {
      this.log(run, 'info', 'branchReady', { branch: run.branch, n: ahead, path: run.worktree })
    }
  }

  private log(run: Run, level: 'info' | 'warn' | 'error', key: MsgKey, params?: Msg['params']): void {
    run.log.push({ at: Date.now(), level, msg: msg(key, params) })
    if (run.log.length > 500) run.log.splice(0, run.log.length - 500)
    this.store.touchRun(run)
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(new Cancelled())
    const t = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    const onAbort = () => {
      clearTimeout(t)
      reject(new Cancelled())
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}
