import type { Run, Session } from '@factory/shared'
import { useEffect, useState } from 'react'
import { api, type Meta } from '../api.ts'
import { useI18n } from '../i18n.tsx'
import { Markdown } from './Markdown.tsx'
import { PipelineGraph } from './PipelineGraph.tsx'
import { TerminalView, type TermMode } from './TerminalView.tsx'
import { agentStyle, Button, cx, Empty, ErrorNote, StatusBadge } from './ui.tsx'

type View = 'terminal' | 'brief' | 'result' | 'log'

function useFile(run: Run, session: Session | undefined, name: 'brief' | 'result', active: boolean) {
  const [text, setText] = useState<string>()
  const running = session && !session.endedAt
  useEffect(() => {
    setText(undefined)
    if (!session || !active) return
    let stop = false
    const load = () =>
      api
        .file(run.id, session.seq, name)
        .then((r) => !stop && setText(r.text))
        .catch(() => {})
    void load()
    const timer = running && name === 'result' ? setInterval(load, 4000) : undefined
    return () => {
      stop = true
      clearInterval(timer)
    }
  }, [run.id, session, name, active, running])
  return text
}

function Copyable({ text }: { text: string }) {
  const { t } = useI18n()
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard?.writeText(text)
        setDone(true)
        setTimeout(() => setDone(false), 1200)
      }}
      className="rounded-md border border-line bg-panel-2 px-2 py-0.5 font-mono text-[11px] text-muted hover:border-line-strong hover:text-fg"
      title={t.copy}
    >
      {done ? t.copied : text}
    </button>
  )
}

const GOOD = new Set(['PASS', 'DONE', 'CLEAR'])

export function RunDetail({ run, meta }: { run: Run; meta: Meta }) {
  const { t, stage, fmt, locale } = useI18n()
  const [seq, setSeq] = useState<number | undefined>()
  const [view, setView] = useState<View>('terminal')
  const [mode, setMode] = useState<TermMode>(() =>
    localStorage.getItem('factory.termMode') === 'watch' ? 'watch' : 'fit',
  )
  const [error, setError] = useState<string>()

  // biome-ignore lint/correctness/useExhaustiveDependencies: reset the selection when another run is opened
  useEffect(() => {
    setSeq(undefined)
    setError(undefined)
  }, [run.id])
  useEffect(() => localStorage.setItem('factory.termMode', mode), [mode])

  const session = run.sessions.find((s) => s.seq === seq) ?? run.sessions.at(-1)
  const brief = useFile(run, session, 'brief', view === 'brief')
  const result = useFile(run, session, 'result', view === 'result')
  const active = run.status === 'running' || run.status === 'needs_human'
  const live = !!session?.terminal && !session.endedAt
  const act = (f: () => Promise<unknown>) => () => {
    setError(undefined)
    f().catch((e: Error) => setError(e.message))
  }
  const agentLabel = (id: Session['agent']) => meta.agents.find((a) => a.id === id)?.label ?? id
  const doc = view === 'brief' ? brief : result

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="px-8 pt-6 pb-4">
        <div className="flex items-start justify-between gap-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <StatusBadge status={run.status} />
              {run.reworks > 0 && (
                <span className="rounded-full border border-warn/40 px-2 py-0.5 font-mono text-[11px] text-warn">
                  ↺ {t.rework} ×{run.reworks}
                </span>
              )}
              {run.input.issue && (
                <a
                  href={run.input.issue.url}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-[12px] text-accent hover:underline"
                >
                  #{run.input.issue.number}
                </a>
              )}
              <span className="font-mono text-[11px] text-subtle">{run.id}</span>
            </div>
            <h2 className="mt-2.5 truncate font-display text-[34px] leading-[1.1] text-fg">{run.title}</h2>
            <dl className="mt-2.5 flex flex-wrap gap-x-6 gap-y-1 text-[12px]">
              <div className="flex gap-2">
                <dt className="text-subtle">{t.branch}</dt>
                <dd className="font-mono text-muted">{run.branch}</dd>
              </div>
              <div className="flex min-w-0 gap-2">
                <dt className="text-subtle">{t.worktree}</dt>
                <dd className="truncate font-mono text-muted" title={run.worktree}>
                  {run.worktree}
                </dd>
              </div>
              {run.prUrl && (
                <div className="flex gap-2">
                  <dt className="text-subtle">{t.pullRequest}</dt>
                  <dd>
                    <a
                      className="font-mono text-accent hover:underline"
                      href={run.prUrl}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {run.prUrl.split('/').slice(-2).join(' #')}
                    </a>
                  </dd>
                </div>
              )}
            </dl>
          </div>
          <div className="flex shrink-0 gap-2 pt-1">
            {(active || run.status === 'queued') && (
              <Button onClick={act(() => api.cancel(run.id))}>{t.cancel}</Button>
            )}
            {(run.status === 'failed' || run.status === 'cancelled') && (
              <Button tone="primary" onClick={act(() => api.retry(run.id))}>
                ↻ {t.retry}
              </Button>
            )}
            {!active && run.status !== 'queued' && (
              <Button
                tone="danger"
                onClick={act(async () => confirm(t.confirmDelete) && api.removeRun(run.id))}
              >
                {t.delete}
              </Button>
            )}
          </div>
        </div>
        {run.error && (
          <p className="mt-4 rounded-lg border border-err/30 bg-err/8 px-3.5 py-2.5 text-[12.5px] text-err">
            {fmt(run.error)}
          </p>
        )}
        <div className="mt-2">
          <ErrorNote error={error} />
        </div>
      </header>

      <section className="dot-grid border-y border-line px-8 pt-5 pb-1">
        <PipelineGraph run={run} stages={meta.stages} />
      </section>

      <section className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center gap-4 border-b border-line bg-panel px-4">
          <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto py-2">
            {run.sessions.map((s) => {
              const selected = session?.id === s.id
              const tone =
                s.status === 'ok'
                  ? GOOD.has(s.verdict ?? '')
                    ? 'text-ok'
                    : 'text-warn'
                  : s.status === 'running'
                    ? 'text-info'
                    : s.status === 'needs_human'
                      ? 'text-warn'
                      : 'text-err'
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSeq(s.seq)}
                  style={agentStyle(s.agent)}
                  className={cx(
                    'flex shrink-0 items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-colors',
                    selected ? 'border-line-strong bg-panel-2' : 'border-transparent hover:bg-panel-2',
                  )}
                  title={`${agentLabel(s.agent)}${s.terminal ? ` · ${s.terminal}` : ''}`}
                >
                  <span className="font-mono text-[10px] text-subtle">{s.seq}</span>
                  <span className="h-2 w-2 rounded-full bg-[var(--a)]" />
                  <span className={cx('text-[12.5px] font-medium', selected ? 'text-fg' : 'text-muted')}>
                    {stage(s.stage)}
                  </span>
                  <span className={cx('font-mono text-[10px]', tone)}>
                    {s.status === 'running' ? '●' : (s.verdict ?? s.status)}
                  </span>
                </button>
              )
            })}
          </div>
          <div className="flex shrink-0 items-center gap-3 py-2">
            <div className="flex rounded-lg border border-line p-0.5">
              {(['terminal', 'brief', 'result', 'log'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setView(k)}
                  className={cx(
                    'rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors',
                    view === k ? 'bg-panel-2 text-fg' : 'text-subtle hover:text-fg',
                  )}
                >
                  {t[k === 'terminal' ? 'screen' : k]}
                </button>
              ))}
            </div>
            {view === 'terminal' && live && (
              <span
                className={cx(
                  'hidden font-mono text-[10.5px] xl:inline',
                  mode === 'fit' ? 'text-accent' : 'text-subtle',
                )}
              >
                {mode === 'fit' ? t.termFitHint : t.termWatchHint}
              </span>
            )}
            {view === 'terminal' && live && (
              <div className="flex rounded-lg border border-line p-0.5" title={t.termModeHint}>
                {(['fit', 'watch'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={cx(
                      'rounded-md px-2.5 py-1 text-[12px] font-medium',
                      mode === m ? 'bg-accent/15 text-accent' : 'text-subtle hover:text-fg',
                    )}
                  >
                    {m === 'fit' ? t.modeFit : t.modeWatch}
                  </button>
                ))}
              </div>
            )}
            {session?.terminal && <Copyable text={`hc attach ${session.terminal}`} />}
          </div>
        </div>

        {!session ? (
          <Empty title={t.loading} />
        ) : view === 'terminal' ? (
          <TerminalView
            key={`${session.id}-${mode}-${live}`}
            runId={run.id}
            seq={session.seq}
            address={session.terminal}
            live={live}
            mode={mode}
          />
        ) : view === 'log' ? (
          <ol className="min-h-0 flex-1 overflow-y-auto px-8 py-4">
            {run.log
              .slice()
              .reverse()
              .map((l) => (
                <li
                  key={`${l.at}-${l.msg.key}`}
                  className="flex gap-4 border-b border-line py-2 text-[12.5px]"
                >
                  <span className="w-20 shrink-0 font-mono text-[11px] text-subtle">
                    {new Date(l.at).toLocaleTimeString(locale === 'zh' ? 'zh-CN' : 'en-GB')}
                  </span>
                  <span
                    className={cx(
                      'mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full',
                      l.level === 'error' ? 'bg-err' : l.level === 'warn' ? 'bg-warn' : 'bg-line-strong',
                    )}
                  />
                  <span
                    className={cx(
                      l.level === 'error' ? 'text-err' : l.level === 'warn' ? 'text-warn' : 'text-fg',
                    )}
                  >
                    {fmt(l.msg)}
                  </span>
                </li>
              ))}
          </ol>
        ) : (
          <div className="min-h-0 flex-1 overflow-y-auto px-8 py-6">
            {doc ? <Markdown text={doc} /> : <Empty title={view === 'result' ? t.noResultYet : t.loading} />}
          </div>
        )}
      </section>
    </div>
  )
}
