import type { Run, StageState } from '@factory/shared'
import { type StageMeta, useFactory } from '../api.ts'
import { useI18n } from '../i18n.tsx'
import { AgentChip, cx } from './ui.tsx'

const BAR: Record<StageState['status'], string> = {
  pending: 'bg-ink-700',
  running: 'bg-sky-400',
  needs_human: 'bg-amber-400',
  passed: 'bg-emerald-400',
  failed: 'bg-rose-400',
  skipped: 'bg-ink-800',
}

/** Compact: one bar per stage. */
export function StageBars({ run }: { run: Run }) {
  const { stage } = useI18n()
  return (
    <div className="flex gap-0.5">
      {run.stages.map((s) => (
        <div
          key={s.id}
          title={`${stage(s.id)} · ${s.status}${s.verdict ? ` · ${s.verdict}` : ''}`}
          className={cx('h-1.5 flex-1 rounded-sm', BAR[s.status], s.status === 'running' && 'animate-pulse')}
        />
      ))}
    </div>
  )
}

/** The pipeline's loops: Wayfinder repeats until the map is clear; test or review failures send work back. */
function Loops({ run }: { run: Run }) {
  const { t } = useI18n()
  const settings = useFactory().settings
  const wf = run.sessions.filter((s) => s.stage === 'wayfinder' && s.status === 'ok').length
  const wfLooped = run.sessions.some((s) => s.stage === 'wayfinder' && s.verdict === 'OPEN')
  const skipped = (id: string) => run.stages.find((s) => s.id === id)?.status === 'skipped'
  return (
    <div className="mt-1 grid grid-cols-7 gap-1.5 text-[10px] leading-tight">
      {!skipped('wayfinder') && (
        <div
          className={cx(
            'col-start-1 rounded-b-md border-x border-b border-dashed px-2 pt-0.5 pb-1 text-center',
            wfLooped ? 'border-amber-600/70 text-amber-300' : 'border-ink-700 text-ink-500',
          )}
          title={t.loopWayfinderHint}
        >
          ↺ OPEN · {wf}/{settings?.maxWayfinderSessions ?? '–'}
        </div>
      )}
      <div
        className={cx(
          'col-span-3 col-start-4 rounded-b-md border-x border-b border-dashed px-2 pt-0.5 pb-1 text-center',
          run.reworks > 0 ? 'border-amber-600/70 text-amber-300' : 'border-ink-700 text-ink-500',
        )}
        title={t.loopReworkHint}
      >
        ↺ {t.loopRework} · {run.reworks}/{settings?.maxReworks ?? '–'}
      </div>
    </div>
  )
}

/** Full: stage, its role and agent, status and verdict, and the loops beneath. */
export function StageTrack({ run, stages }: { run: Run; stages: StageMeta[] }) {
  const { stage, role, t } = useI18n()
  return (
    <div>
      <ol className="grid grid-cols-7 gap-1.5 [&>li]:min-w-0">
        {run.stages.map((s, i) => {
          const meta = stages[i]
          const agent = meta?.role ? run.roles[meta.role] : undefined
          return (
            <li
              key={s.id}
              className={cx(
                'relative rounded-lg border px-2.5 pt-2.5 pb-2',
                s.status === 'skipped'
                  ? 'border-dashed border-ink-800 opacity-50'
                  : 'border-ink-800 bg-ink-850',
                s.status === 'running' && 'border-sky-800/80',
                s.status === 'needs_human' && 'border-amber-700/80',
              )}
            >
              <div className={cx('absolute inset-x-0 top-0 h-0.5 rounded-t-lg', BAR[s.status])} />
              <div className="flex items-baseline justify-between gap-1">
                <span className="text-[13px] font-semibold text-ink-100">{stage(s.id)}</span>
                <span className="font-mono text-[10px] text-ink-500">{String(i + 1).padStart(2, '0')}</span>
              </div>
              <div className="mt-1 truncate text-[11px] text-ink-400">
                {meta?.role ? role(meta.role) : t.role_none}
              </div>
              <div className="mt-2 flex min-h-5 items-center justify-between gap-1">
                {agent ? <AgentChip agent={agent} /> : <span />}
                {s.verdict && (
                  <span
                    className={cx(
                      'truncate font-mono text-[10px]',
                      ['PASS', 'DONE', 'CLEAR'].includes(s.verdict) ? 'text-emerald-400' : 'text-amber-400',
                    )}
                  >
                    {s.verdict}
                  </span>
                )}
              </div>
            </li>
          )
        })}
      </ol>
      <Loops run={run} />
    </div>
  )
}
