// Agent catalog: how each CLI starts interactively, how it names a skill, how it accepts folder trust.
import { execFile } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import type { AgentId, AgentInfo, StageId } from '@factory/shared'

export interface LaunchContext {
  /** First message: names the skill, then points at the brief file. */
  prompt: string
  stage: StageId
  briefPath: string
  resultPath: string
  runDir: string
}

export interface AgentSpec {
  id: AgentId
  label: string
  bin: string
  /** Interactive launch; the first message travels with the launch (hc: never send to a booting agent). */
  argv(ctx: LaunchContext): string[]
  /** How the first message invokes a skill. */
  skillRef(skill: string): string
  /** Keys that accept the folder-trust prompt shown in a new folder. */
  trustKeys: string[]
}

const MOCK_SCRIPT = fileURLToPath(new URL('./mock-agent.ts', import.meta.url))

export const AGENTS: Record<AgentId, AgentSpec> = {
  claude: {
    id: 'claude',
    label: 'Claude Code',
    bin: 'claude',
    argv: (c) => ['claude', '--dangerously-skip-permissions', c.prompt],
    skillRef: (s) => `/${s}`,
    trustKeys: ['down', 'enter'],
  },
  codex: {
    id: 'codex',
    label: 'Codex',
    bin: 'codex',
    argv: (c) => ['codex', '--dangerously-bypass-approvals-and-sandbox', c.prompt],
    skillRef: (s) => `$${s}`,
    trustKeys: ['enter'],
  },
  pi: {
    id: 'pi',
    label: 'pi',
    bin: 'pi',
    argv: (c) => ['pi', c.prompt],
    skillRef: (s) => `/skill:${s}`,
    trustKeys: [],
  },
  agy: {
    id: 'agy',
    label: 'Antigravity',
    bin: 'agy',
    argv: (c) => ['agy', '--dangerously-skip-permissions', '-i', c.prompt],
    skillRef: (s) => `Use the ${s} skill.`,
    trustKeys: ['enter'],
  },
  mock: {
    id: 'mock',
    label: 'Demo (mock)',
    bin: process.execPath,
    argv: (c) => [process.execPath, MOCK_SCRIPT, c.stage, c.resultPath, c.runDir],
    skillRef: (s) => `/${s}`,
    trustKeys: [],
  },
}

function version(bin: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    execFile(bin, ['--version'], { timeout: 10_000 }, (err, stdout) => {
      resolve(err ? undefined : stdout.trim().split('\n')[0])
    })
  })
}

let cache: AgentInfo[] | undefined

export async function detectAgents(refresh = false): Promise<AgentInfo[]> {
  if (cache && !refresh) return cache
  cache = await Promise.all(
    Object.values(AGENTS).map(async (a) => {
      const v = a.id === 'mock' ? process.version : await version(a.bin)
      return { id: a.id, label: a.label, bin: a.bin, installed: v !== undefined, version: v }
    }),
  )
  return cache
}
