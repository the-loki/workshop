// Domain model shared by the server and the web app.

export type Locale = 'en' | 'zh'

/**
 * A localizable message: the server stores keys and params, clients render them in their own language.
 * A param named `stage` is rendered as the stage's label; a nested Msg is rendered recursively.
 */
export interface Msg {
  key: MsgKey
  params?: Record<string, string | number | Msg>
}

export type MsgKey =
  | 'raw'
  | 'created'
  | 'interrupted'
  | 'cancelled'
  | 'requeued'
  | 'worktreeReady'
  | 'initialCommit'
  | 'wayfinderOpen'
  | 'wayfinderExhausted'
  | 'stageFailed'
  | 'stageBlocked'
  | 'reworkExhausted'
  | 'reworkStart'
  | 'pipelineDone'
  | 'sessionStart'
  | 'sessionVerdict'
  | 'sessionFailed'
  | 'needsHuman'
  | 'resumed'
  | 'trustAccepted'
  | 'nudged'
  | 'dirtyWorktree'
  | 'noNewCommits'
  | 'prOpened'
  | 'branchReady'
  | 'noVerdict'
  | 'agentExited'
  | 'invalidStatus'
  | 'terminalGone'
  | 'timeout'
  | 'nudgeExhausted'

/** Agents that can take a role. `mock` is a demo agent that spends no tokens. */
export type AgentId = 'claude' | 'codex' | 'pi' | 'agy' | 'mock'

/** Roles on the pipeline. Within a run each role is played by one agent. */
export type RoleId = 'designer' | 'planner' | 'implementer' | 'tester' | 'reviewer'

/** Stages of the fixed pipeline, executed in this order. */
export type StageId = 'wayfinder' | 'spec' | 'tickets' | 'implement' | 'test' | 'review' | 'deliver'

export const STAGE_ORDER: StageId[] = [
  'wayfinder',
  'spec',
  'tickets',
  'implement',
  'test',
  'review',
  'deliver',
]

export const ROLE_IDS: RoleId[] = ['designer', 'planner', 'implementer', 'tester', 'reviewer']

export interface AgentInfo {
  id: AgentId
  label: string
  bin: string
  installed: boolean
  version?: string
}

export interface Project {
  id: string
  name: string
  /** Overrides the global role → agent mapping for this project only. */
  roles?: Partial<Record<RoleId, AgentId>>
  /** Runs of this project that may execute at once; projects never share slots. */
  maxConcurrentRuns?: number
  /** Local repository path; each run works in its own git worktree. */
  repoPath: string
  baseBranch: string
  /** owner/repo, for pulling issues and opening PRs. */
  github?: string
  /** local: the Wayfinder map and tickets live as markdown in the run folder; github: on GitHub Issues. */
  tracker: 'local' | 'github'
  /** Whether the deliver stage pushes the branch and opens a PR. */
  autoPR: boolean
  /** Periodically pull issues carrying a label and dispatch them. */
  intake: { enabled: boolean; label: string }
}

/** Global defaults; a project can override roles and concurrency. */
export interface Settings {
  roles: Record<RoleId, AgentId>
  /** Language of the instructions and briefs sent to agents. */
  agentLanguage: Locale
  maxConcurrentRuns: number
  /** Wayfinder resolves one ticket per session; at most this many sessions. */
  maxWayfinderSessions: number
  /** At most this many rework loops after test or review rejects. */
  maxReworks: number
  stageTimeoutMin: number
  /** Auto-accept an agent's "trust this folder" prompt in a fresh worktree. */
  autoTrust: boolean
}

export type RunStatus = 'queued' | 'running' | 'needs_human' | 'succeeded' | 'failed' | 'cancelled'
export type StageStatus = 'pending' | 'running' | 'needs_human' | 'passed' | 'failed' | 'skipped'

export interface IssueRef {
  number: number
  url: string
  title: string
  body: string
  labels: string[]
}

export interface RunInput {
  title: string
  request: string
  issue?: IssueRef
}

export interface StageState {
  id: StageId
  status: StageStatus
  /** Verdict of the latest session, e.g. PASS, CHANGES_REQUESTED. */
  verdict?: string
}

export interface Session {
  id: string
  /** Sequence number; also the prefix of the session folder. */
  seq: number
  stage: StageId
  role: RoleId
  agent: AgentId
  /** herdr-core terminal address, e.g. t21. */
  terminal?: string
  terminalName: string
  dir: string
  startedAt: number
  endedAt?: number
  status: 'running' | 'needs_human' | 'ok' | 'failed' | 'cancelled'
  verdict?: string
  note?: Msg
}

export interface LogEntry {
  at: number
  level: 'info' | 'warn' | 'error'
  msg: Msg
}

export interface Run {
  id: string
  projectId: string
  title: string
  input: RunInput
  startStage: StageId
  roles: Record<RoleId, AgentId>
  status: RunStatus
  stages: StageState[]
  sessions: Session[]
  reworks: number
  branch: string
  worktree: string
  dir: string
  prUrl?: string
  error?: Msg
  log: LogEntry[]
  createdAt: number
  updatedAt: number
}

export interface GithubIssue {
  number: number
  title: string
  url: string
  body: string
  labels: string[]
  author: string
  updatedAt: string
  /** The run this issue was already dispatched to. */
  runId?: string
}

export type ServerEvent =
  | { type: 'run'; run: Run }
  | { type: 'run-removed'; id: string; projectId: string }
  | { type: 'state' }
