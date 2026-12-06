import assert from 'node:assert/strict'
import { type ChildProcess, execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import type { Project, Run } from '@factory/shared'
import { formatMsg } from '@factory/shared'
import { Engine } from '../src/engine.ts'
import { HcError, type TerminalDriver, type TerminalInfo } from '../src/hc.ts'
import { parseVerdict } from '../src/pipeline.ts'
import { directive, firstMessage } from '../src/prompts.ts'
import { Store } from '../src/store.ts'

/** Child processes stand in for hc terminals: plain programs report no agent status and end on exit. */
function processDriver(): TerminalDriver & { sent: string[] } {
  const procs = new Map<string, { child: ChildProcess; out: string; exit: number | null; done: boolean }>()
  let n = 0
  return {
    sent: [],
    async run({ cwd, argv }) {
      const address = `t${++n}`
      const child = spawn(argv[0], argv.slice(1), { cwd, env: { ...process.env, MOCK_DELAY_MS: '5' } })
      const p = { child, out: '', exit: null as number | null, done: false }
      child.stdout?.on('data', (d) => {
        p.out += d
      })
      child.stderr?.on('data', (d) => {
        p.out += d
      })
      child.on('exit', (code) => {
        p.exit = code
        p.done = true
      })
      procs.set(address, p)
      return address
    },
    async get(address): Promise<TerminalInfo | null> {
      const p = procs.get(address)
      if (!p) return null
      return {
        address,
        name: null,
        state: p.done ? 'finished' : 'live',
        status: null,
        turn: 0,
        exitCode: p.exit,
      }
    },
    async read(address) {
      return procs.get(address)?.out ?? ''
    },
    async send(_a, text) {
      this.sent.push(text)
    },
    async keys() {},
    async interrupt() {},
    async kill(address) {
      procs.get(address)?.child.kill()
    },
    async remove(address) {
      procs.delete(address)
    },
  }
}

function tempRepo(): string {
  const repo = mkdtempSync(join(tmpdir(), 'factory-repo-'))
  const git = (...args: string[]) => execFileSync('git', ['-C', repo, ...args])
  git('init', '-q', '-b', 'main')
  git('config', 'user.email', 'test@example.com')
  git('config', 'user.name', 'test')
  writeFileSync(join(repo, 'README.md'), '# demo\n')
  git('add', '.')
  git('commit', '-q', '-m', 'init')
  return repo
}

function addProject(store: Store, id: string, extra: Partial<Project> = {}): Project {
  const project: Project = {
    id,
    name: id,
    repoPath: tempRepo(),
    baseBranch: 'main',
    tracker: 'local',
    autoPR: false,
    intake: { enabled: false, label: 'factory' },
    ...extra,
  }
  store.state.projects.push(project)
  return project
}

function setup(driver: TerminalDriver) {
  const home = mkdtempSync(join(tmpdir(), 'factory-home-'))
  const store = new Store(home)
  store.state.settings.agentLanguage = 'zh'
  const project = addProject(store, 'p1')
  store.state.settings.roles = {
    designer: 'mock',
    planner: 'mock',
    implementer: 'mock',
    tester: 'mock',
    reviewer: 'mock',
  }
  const engine = new Engine({
    store,
    driver,
    skillsDir: '/skills',
    pollMs: 20,
    startupGraceMs: 50,
    idleGraceMs: 50,
  })
  return { store, engine, project }
}

async function settle(store: Store, run: Run, ms = 20_000): Promise<Run> {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (['succeeded', 'failed', 'cancelled'].includes(run.status)) return run
    await new Promise((r) => setTimeout(r, 25))
  }
  store.flush()
  throw new Error(`run did not settle within ${ms}ms; status ${run.status}`)
}

test('a run walks the whole Wayfinder-based pipeline and reworks once after review rejects', async () => {
  const { store, engine, project } = setup(processDriver())
  const run = engine.createRun({ project, input: { title: '演示需求', request: '做一个 markdown 产物' } })
  await settle(store, run)

  assert.equal(run.status, 'succeeded', run.error && formatMsg('en', run.error))
  assert.deepEqual(
    run.sessions.map((s) => `${s.stage}:${s.verdict}`),
    [
      'wayfinder:OPEN',
      'wayfinder:CLEAR',
      'spec:DONE',
      'tickets:DONE',
      'implement:DONE',
      'test:PASS',
      'review:CHANGES_REQUESTED',
      'implement:DONE',
      'test:PASS',
      'review:PASS',
    ],
  )
  assert.equal(run.reworks, 1)
  assert.ok(run.stages.every((s) => s.status === 'passed'))

  // Every brief carries the Wayfinder directive, the identity and this stage's goal.
  for (const s of run.sessions) {
    const brief = readFileSync(join(s.dir, 'brief.md'), 'utf8')
    assert.ok(brief.includes(directive('zh')), `${s.stage} brief lacks the Wayfinder directive`)
    assert.ok(
      brief.includes('## 你的身份') && brief.includes('## 本阶段'),
      `${s.stage} brief lacks identity or stage goal`,
    )
  }
  // The rework implementation got a pointer to the review feedback.
  const rework = run.sessions[7]
  assert.ok(
    readFileSync(join(rework.dir, 'brief.md'), 'utf8').includes(join(run.sessions[6].dir, 'result.md')),
  )
  // The branch carries both implementations' commits.
  const log = execFileSync('git', ['-C', run.worktree, 'log', '--oneline', 'main..HEAD']).toString()
  assert.equal(log.trim().split('\n').length, 2)
  assert.ok(existsSync(join(run.dir, 'tracker', 'map.md')))
})

test('an agent that ends its turn without a result file is reminded, then judged by the file', async () => {
  // Pretend to be an interactive agent: stays alive, working then idle; writes the result only when reminded.
  const results = new Map<string, string>()
  const polls = new Map<string, number>()
  const sent: string[] = []
  const driver: TerminalDriver = {
    ...processDriver(),
    async run({ argv }) {
      const address = `agent${results.size + 1}`
      results.set(address, argv[3]) // mock argv: node script stage resultPath runDir
      return address
    },
    async get(address) {
      const n = (polls.get(address) ?? 0) + 1
      polls.set(address, n)
      return {
        address,
        name: null,
        state: 'live',
        status: n < 3 ? 'working' : 'idle',
        turn: 1,
        exitCode: null,
      }
    },
    async send(address, text) {
      sent.push(text)
      writeFileSync(results.get(address) as string, 'STATUS: PASS\n\n补写的结果\n')
    },
    async read() {
      return ''
    },
  }
  const { store, engine, project } = setup(driver)
  const run = engine.createRun({ project, input: { title: 't', request: 'r' }, startStage: 'test' })
  await settle(store, run)

  assert.equal(run.status, 'succeeded', run.error && formatMsg('en', run.error))
  assert.deepEqual(
    run.sessions.map((s) => `${s.stage}:${s.verdict}`),
    ['test:PASS', 'review:PASS'],
  )
  assert.equal(sent.length, 2)
  assert.ok(sent.every((m) => m.includes(directive('zh'))))
})

test('the verdict comes from the first line and must be allowed for the stage', () => {
  assert.equal(parseVerdict('review', 'STATUS: CHANGES_REQUESTED\n...'), 'CHANGES_REQUESTED')
  assert.equal(parseVerdict('test', '\n**STATUS:** pass\n'), 'PASS')
  assert.equal(parseVerdict('test', 'STATUS: DONE'), undefined)
  assert.equal(parseVerdict('spec', '总结\nSTATUS: DONE'), undefined)
})

test('the first message carries the skill, the Wayfinder directive, the identity and the stage goal', () => {
  const msg = firstMessage('zh', 'implement', '/implement', '/b.md', '/r.md')
  assert.ok(msg.startsWith('/implement '))
  assert.ok(msg.includes(directive('zh')))
  assert.ok(msg.includes('你的身份') && msg.includes('实现者') && msg.includes('本阶段：实现'))
})

test('the English first message carries the same parts', () => {
  const m = firstMessage('en', 'review', '/code-review', '/b.md', '/r.md')
  assert.ok(m.includes(directive('en')))
  assert.ok(m.includes('Your identity') && m.includes('Reviewer') && m.includes('This stage: Review'))
})

test('projects are isolated: own folders, own slots, own role mapping', async () => {
  const { store, engine } = setup(processDriver())
  // A: one slot, two runs, a project-level role override. B: its own run must not wait behind A's queue.
  const a = addProject(store, 'pa', { maxConcurrentRuns: 1, roles: { reviewer: 'mock' } })
  const b = addProject(store, 'pb', { roles: { reviewer: 'mock' } })
  store.state.settings.roles.reviewer = 'claude'
  const a1 = engine.createRun({ project: a, input: { title: 'a1', request: 'r' }, startStage: 'test' })
  const a2 = engine.createRun({ project: a, input: { title: 'a2', request: 'r' }, startStage: 'test' })
  const b1 = engine.createRun({ project: b, input: { title: 'b1', request: 'r' }, startStage: 'test' })

  assert.equal(a1.status, 'running')
  assert.equal(a2.status, 'queued', 'A has one slot')
  assert.equal(b1.status, 'running', "B does not share A's slots")
  assert.equal(a1.roles.reviewer, 'mock')

  await Promise.all([settle(store, a1), settle(store, a2), settle(store, b1)])
  for (const r of [a1, a2, b1]) assert.equal(r.status, 'succeeded', r.error && formatMsg('en', r.error))
  assert.ok(a1.dir.startsWith(join(store.home, 'projects', 'pa')))
  assert.ok(b1.worktree.startsWith(join(store.home, 'projects', 'pb')))
  // Each run's worktree belongs to its own project's repository.
  const common = (w: string) =>
    execFileSync('git', ['-C', w, 'rev-parse', '--git-common-dir']).toString().trim()
  assert.equal(common(a1.worktree), join(a.repoPath, '.git'))
  assert.equal(common(b1.worktree), join(b.repoPath, '.git'))
})

test('a folder-trust prompt is accepted even when the agent reports no status (codex)', async () => {
  const keys: string[][] = []
  let accepted = false
  let polls = 0
  let current: Run | undefined
  const driver: TerminalDriver = {
    ...processDriver(),
    async run() {
      return 'codex1'
    },
    async get(address) {
      // Before the keys: no status at all, like codex. After: works for a moment, writes the result, goes idle.
      if (accepted) polls++
      if (polls === 3 && current) writeFileSync(join(current.sessions[0].dir, 'result.md'), 'STATUS: PASS\n')
      const status = !accepted ? null : polls < 3 ? 'working' : 'idle'
      return { address, name: null, state: 'live', status, turn: accepted ? 1 : 0, exitCode: null }
    },
    async read() {
      return accepted ? '' : 'Trust this folder?\n› 1. Trust and continue'
    },
    async keys(_a, k) {
      keys.push(k)
      accepted = true
    },
  }
  const { store, engine, project } = setup(driver)
  store.state.settings.roles.tester = 'codex'
  const run = engine.createRun({ project, input: { title: 't', request: 'r' }, startStage: 'test' })
  current = run
  // Only the test stage matters here; stop before review.
  while (run.sessions[0]?.status !== 'ok' && run.status !== 'failed')
    await new Promise((r) => setTimeout(r, 20))
  engine.cancel(run.id)
  await settle(store, run)
  assert.equal(run.sessions[0].verdict, 'PASS', run.error && formatMsg('en', run.error))
  assert.deepEqual(keys, [['enter']])
  assert.ok(run.log.some((l) => l.msg.key === 'trustAccepted'))
})

test('a repository with no commits gets an empty root commit, without touching its files', async () => {
  const { store, engine } = setup(processDriver())
  const repo = mkdtempSync(join(tmpdir(), 'factory-empty-'))
  execFileSync('git', ['-C', repo, 'init', '-q', '-b', 'master'])
  writeFileSync(join(repo, 'draft.txt'), 'untracked work\n')
  const project = addProject(store, 'empty', { repoPath: repo, baseBranch: 'master' })
  const run = engine.createRun({ project, input: { title: 't', request: 'r' }, startStage: 'implement' })
  await settle(store, run)

  assert.equal(run.status, 'succeeded', run.error && formatMsg('en', run.error))
  assert.ok(run.log.some((l) => l.msg.key === 'initialCommit'))
  const git = (...a: string[]) =>
    execFileSync('git', ['-C', repo, ...a])
      .toString()
      .trim()
  assert.equal(git('log', '--format=%s', 'master'), 'chore: initial commit')
  assert.equal(git('status', '--porcelain'), '?? draft.txt')
})

test('transient hc failures do not end a session or kill its terminal', async () => {
  const killed: string[] = []
  let polls = 0
  let current: Run | undefined
  const driver: TerminalDriver = {
    ...processDriver(),
    async run() {
      return 'agent1'
    },
    async get(address) {
      polls++
      if (polls === 2 || polls === 3) throw new HcError('unavailable', 'registry persistence timed out')
      if (polls === 5 && current) writeFileSync(join(current.sessions[0].dir, 'result.md'), 'STATUS: PASS\n')
      return {
        address,
        name: null,
        state: 'live',
        status: polls < 5 ? 'working' : 'idle',
        turn: 1,
        exitCode: null,
      }
    },
    async kill(address) {
      killed.push(address)
    },
  }
  const { store, engine, project } = setup(driver)
  const run = engine.createRun({ project, input: { title: 't', request: 'r' }, startStage: 'test' })
  current = run
  while (run.sessions[0]?.status !== 'ok' && run.status !== 'failed')
    await new Promise((r) => setTimeout(r, 20))
  assert.equal(run.sessions[0].verdict, 'PASS', run.error && formatMsg('en', run.error))
  // Killed only after success, never because of the failed polls.
  assert.ok(polls >= 5)
  assert.deepEqual(killed, ['agent1'])
  engine.cancel(run.id)
  await settle(store, run)
})
