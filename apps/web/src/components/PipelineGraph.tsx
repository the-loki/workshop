import type { Run, StageState } from '@factory/shared'
import { useLayoutEffect, useRef, useState } from 'react'
import { type StageMeta, useFactory } from '../api.ts'
import { useI18n } from '../i18n.tsx'
import { AgentChip, cx } from './ui.tsx'

const NODE_H = 112
const GAP = 22
const LOOP_H = 58

const GOOD = new Set(['PASS', 'DONE', 'CLEAR'])

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null)
  const [width, setWidth] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return { ref, width }
}

function StatusGlyph({ s }: { s: StageState }) {
  const base = 'grid h-5 w-5 place-items-center rounded-full text-[10px] font-bold'
  if (s.status === 'passed') return <span className={cx(base, 'bg-ok/15 text-ok')}>✓</span>
  if (s.status === 'failed') return <span className={cx(base, 'bg-err/15 text-err')}>✕</span>
  if (s.status === 'running')
    return (
      <span className={cx(base, 'text-info')}>
        <span className="live-dot h-2 w-2 rounded-full bg-current" />
      </span>
    )
  if (s.status === 'needs_human') return <span className={cx(base, 'bg-warn/15 text-warn')}>!</span>
  if (s.status === 'skipped') return <span className={cx(base, 'text-subtle')}>–</span>
  return <span className={cx(base, 'border border-line-strong')} />
}

/** The fixed pipeline as a graph: stages, the flow between them, and the two loops beneath. */
export function PipelineGraph({ run, stages }: { run: Run; stages: StageMeta[] }) {
  const { stage, role, t } = useI18n()
  const settings = useFactory().settings
  const { ref, width } = useWidth<HTMLDivElement>()
  const n = run.stages.length
  const w = width > 0 ? (width - GAP * (n - 1)) / n : 0
  const left = (i: number) => i * (w + GAP)
  const cx_ = (i: number) => left(i) + w / 2

  const idx = (id: string) => run.stages.findIndex((s) => s.id === id)
  const wfRounds = run.sessions.filter((s) => s.stage === 'wayfinder' && s.status === 'ok').length
  const wfLooped = run.sessions.some((s) => s.stage === 'wayfinder' && s.verdict === 'OPEN')
  const wfSkipped = run.stages[0]?.status === 'skipped'
  const reworkHot = run.reworks > 0

  const edge = (i: number) => {
    const a = run.stages[i]
    const b = run.stages[i + 1]
    if (a.status === 'skipped') return 'idle'
    if (a.status === 'passed' && (b.status === 'running' || b.status === 'needs_human')) return 'flow'
    if (a.status === 'passed') return 'done'
    return 'idle'
  }

  const im = idx('implement')
  const te = idx('test')
  const rv = idx('review')
  const yBase = NODE_H + 2
  const yLoop = NODE_H + 34

  return (
    <div ref={ref} className="relative" style={{ height: NODE_H + LOOP_H }}>
      {w > 0 && (
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-visible"
          width={width}
          height={NODE_H + LOOP_H}
        >
          <defs>
            {(['line', 'accent', 'ok', 'warn'] as const).map((c) => (
              <marker
                key={c}
                id={`arrow-${c}`}
                viewBox="0 0 8 8"
                refX="7"
                refY="4"
                markerWidth="7"
                markerHeight="7"
                orient="auto-start-reverse"
              >
                <path d="M0 0 L8 4 L0 8 z" fill={`var(--${c === 'line' ? 'line-strong' : c})`} />
              </marker>
            ))}
          </defs>
          {run.stages.slice(0, -1).map((s, i) => {
            const kind = edge(i)
            const color =
              kind === 'flow' ? 'var(--accent)' : kind === 'done' ? 'var(--ok)' : 'var(--line-strong)'
            const marker = kind === 'flow' ? 'accent' : kind === 'done' ? 'ok' : 'line'
            return (
              <line
                key={s.id}
                x1={left(i) + w + 3}
                x2={left(i + 1) - 4}
                y1={NODE_H / 2}
                y2={NODE_H / 2}
                stroke={color}
                strokeWidth={kind === 'idle' ? 1.25 : 1.75}
                strokeDasharray={kind === 'idle' ? '3 3' : undefined}
                className={kind === 'flow' ? 'flow' : undefined}
                markerEnd={`url(#arrow-${marker})`}
              />
            )
          })}
          {!wfSkipped && (
            <path
              d={`M ${cx_(0) + w * 0.22} ${yBase} C ${cx_(0) + w * 0.22} ${yLoop + 6}, ${cx_(0) - w * 0.22} ${yLoop + 6}, ${cx_(0) - w * 0.22} ${yBase + 2}`}
              fill="none"
              stroke={wfLooped ? 'var(--warn)' : 'var(--line-strong)'}
              strokeWidth={1.4}
              strokeDasharray={wfLooped ? undefined : '3 3'}
              markerEnd={`url(#arrow-${wfLooped ? 'warn' : 'line'})`}
            />
          )}
          {im >= 0 && rv >= 0 && (
            <g
              fill="none"
              stroke={reworkHot ? 'var(--warn)' : 'var(--line-strong)'}
              strokeWidth={1.4}
              strokeDasharray={reworkHot ? undefined : '3 3'}
            >
              <path
                d={`M ${cx_(rv)} ${yBase} V ${yLoop - 8} Q ${cx_(rv)} ${yLoop} ${cx_(rv) - 8} ${yLoop} H ${cx_(im) + 8} Q ${cx_(im)} ${yLoop} ${cx_(im)} ${yLoop - 8} V ${yBase + 2}`}
                markerEnd={`url(#arrow-${reworkHot ? 'warn' : 'line'})`}
              />
              <path d={`M ${cx_(te)} ${yBase} V ${yLoop}`} />
            </g>
          )}
        </svg>
      )}

      {w > 0 &&
        run.stages.map((s, i) => {
          const meta = stages[i]
          const agent = meta?.role ? run.roles[meta.role] : undefined
          const active = s.status === 'running' || s.status === 'needs_human'
          return (
            <div
              key={s.id}
              className={cx(
                'absolute top-0 flex flex-col rounded-xl border px-3 pt-2.5 pb-2.5 transition-all',
                s.status === 'skipped'
                  ? 'border-dashed border-line bg-transparent opacity-45'
                  : 'border-line bg-panel',
                s.status === 'running' &&
                  'border-info/60 shadow-[0_0_0_3px_color-mix(in_oklab,var(--info)_12%,transparent)]',
                s.status === 'needs_human' &&
                  'border-warn/70 shadow-[0_0_0_3px_color-mix(in_oklab,var(--warn)_14%,transparent)]',
                s.status === 'failed' && 'border-err/50',
              )}
              style={{ left: left(i), width: w, height: NODE_H }}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] tracking-wider text-subtle">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <StatusGlyph s={s} />
              </div>
              <div
                className={cx(
                  'mt-1 truncate text-[15px] font-semibold tracking-tight',
                  active ? 'text-fg' : 'text-fg/90',
                )}
              >
                {stage(s.id)}
              </div>
              <div className="truncate text-[11.5px] text-muted">
                {meta?.role ? role(meta.role) : t.role_none}
              </div>
              <div className="mt-auto flex items-center justify-between gap-1">
                {agent ? (
                  <AgentChip agent={agent} />
                ) : (
                  <span className="font-mono text-[11px] text-subtle">git</span>
                )}
                {s.verdict && (
                  <span
                    className={cx(
                      'truncate font-mono text-[10px]',
                      GOOD.has(s.verdict) ? 'text-ok' : 'text-warn',
                    )}
                    title={s.verdict}
                  >
                    {s.verdict === 'CHANGES_REQUESTED' ? 'CHANGES' : s.verdict}
                  </span>
                )}
              </div>
            </div>
          )
        })}

      {w > 0 && !wfSkipped && (
        <div
          className={cx(
            'absolute font-mono text-[10.5px] whitespace-nowrap',
            wfLooped ? 'text-warn' : 'text-subtle',
          )}
          style={{ left: cx_(0), top: yLoop + 4, transform: 'translateX(-50%)' }}
          title={t.loopWayfinderHint}
        >
          ↺ OPEN · {wfRounds}/{settings?.maxWayfinderSessions ?? '–'}
        </div>
      )}
      {w > 0 && im >= 0 && rv >= 0 && (
        <div
          className={cx(
            'absolute rounded-full border bg-bg px-2 font-mono text-[10.5px] whitespace-nowrap',
            reworkHot ? 'border-warn/50 text-warn' : 'border-line text-subtle',
          )}
          style={{ left: (cx_(im) + cx_(rv)) / 2, top: yLoop - 9, transform: 'translateX(-50%)' }}
          title={t.loopReworkHint}
        >
          ↺ {t.loopRework} · {run.reworks}/{settings?.maxReworks ?? '–'}
        </div>
      )}
    </div>
  )
}

/** Compact: one segment per stage. */
export function StageBars({ run }: { run: Run }) {
  const { stage } = useI18n()
  const tone: Record<StageState['status'], string> = {
    pending: 'bg-line-strong',
    running: 'bg-info',
    needs_human: 'bg-warn',
    passed: 'bg-ok',
    failed: 'bg-err',
    skipped: 'bg-line',
  }
  return (
    <div className="flex gap-[3px]">
      {run.stages.map((s) => (
        <div
          key={s.id}
          title={`${stage(s.id)} · ${s.status}${s.verdict ? ` · ${s.verdict}` : ''}`}
          className={cx('h-1 flex-1 rounded-full', tone[s.status], s.status === 'running' && 'animate-pulse')}
        />
      ))}
    </div>
  )
}
