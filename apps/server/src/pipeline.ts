// The fixed pipeline: stages, the role that plays each, the skill it uses, and its verdict vocabulary.
// The route follows Wayfinder: clear the fog of decisions first (wayfinder), then write the spec (to-spec),
// slice tickets (to-tickets), implement (implement + tdd), test, two-axis review (code-review), deliver.
import type { RoleId, Session, StageId } from '@factory/shared'

export interface StageDef {
  id: StageId
  /** null: done by the pipeline itself, no agent. */
  role: RoleId | null
  skill?: string
  /** Allowed values of the result file's `STATUS:` line; the first one means "passed". */
  verdicts: string[]
}

export const STAGES: Record<StageId, StageDef> = {
  wayfinder: { id: 'wayfinder', role: 'designer', skill: 'wayfinder', verdicts: ['CLEAR', 'OPEN'] },
  spec: { id: 'spec', role: 'designer', skill: 'to-spec', verdicts: ['DONE', 'BLOCKED'] },
  tickets: { id: 'tickets', role: 'planner', skill: 'to-tickets', verdicts: ['DONE', 'BLOCKED'] },
  implement: { id: 'implement', role: 'implementer', skill: 'implement', verdicts: ['DONE', 'BLOCKED'] },
  test: { id: 'test', role: 'tester', skill: 'tdd', verdicts: ['PASS', 'FAIL'] },
  review: { id: 'review', role: 'reviewer', skill: 'code-review', verdicts: ['PASS', 'CHANGES_REQUESTED'] },
  deliver: { id: 'deliver', role: null, verdicts: ['DONE'] },
}

export const FAILING_VERDICTS = new Set(['FAIL', 'CHANGES_REQUESTED'])

export function resultPathOf(session: Session): string {
  return `${session.dir}/result.md`
}

/** Read the verdict from the first non-empty line of a result file; undefined when it is not allowed. */
export function parseVerdict(stage: StageId, text: string): string | undefined {
  const line = text.split('\n').find((l) => l.trim() !== '')
  const m = line?.match(/^\s*\**\s*STATUS\s*:\s*\**\s*([A-Z_]+)/i)
  const v = m?.[1]?.toUpperCase()
  return v && STAGES[stage].verdicts.includes(v) ? v : undefined
}
