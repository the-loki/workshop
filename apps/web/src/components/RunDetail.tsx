import type { Run, Session } from '@factory/shared'
import { useEffect, useRef, useState } from 'react'
import { api, type Meta } from '../api.ts'
import { useI18n } from '../i18n.tsx'
import { StageTrack } from './StageTrack.tsx'
import { AgentChip, Button, cx, ErrorNote, Input, StatusPill } from './ui.tsx'

type Tab = 'screen' | 'brief' | 'result'

function useSessionText(run: Run, session: Session | undefined, tab: Tab) {
  const [text, setText] = useState('')
  const [live, setLive] = useState(false)
  const running = session && !session.endedAt
  useEffect(() => {
    if (!session) return
    let stop = false
    const load = async () => {
      try {
        if (tab === 'screen') {
          const r = await api.screen(run.id, session.seq)
          if (!stop) {
            setText(r.text)
            setLive(r.live)
          }
        } else {
          const r = await api.file(run.id, session.seq, tab)
          if (!stop) setText(r.text)
        }
      } catch (e) {
        if (!stop) setText(String(e))
      }
    }
    void load()
    // The live screen refreshes; a result file may appear while the session runs.
    const timer = running ? setInterval(load, tab === 'screen' ? 1500 : 4000) : undefined
    return () => {
      stop = true
      clearInterval(timer)
    }
  }, [run.id, session, tab, running])
  return { text, live }
}

function Copyable({ text }: { text: string }) {
  const { t } = useI18n()
  const [done, setDone] = useState(false)
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(text)
        setDone(true)
        setTimeout(() => setDone(false), 1200)
      }}
      className="rounded border border-ink-700 bg-ink-850 px-1.5 font-mono text-[11px] text-ink-200 hover:border-ink-500"
      title={t.copy}
    >
      {text} <span className="text-ink-500">{done ? `· ${t.copied}` : '⧉'}</span>
    </button>
  )
}

export function RunDetail({ run, meta }: { run: Run; meta: Meta }) {
  const { t, stage, role, fmt, locale } = useI18n()
  const [seq, setSeq] = useState<number | undefined>()
  const [tab, setTab] = useState<Tab>('screen')
  const [message, setMessage] = useState('')
  const [error, setError] = useState<string>()
  const screenRef = useRef<HTMLPreElement>(null)

  // Follow the newest session unless the user picked one.
  const latest = run.sessions.at(-1)
  const session = run.sessions.find((s) => s.seq === seq) ?? latest
  const { text, live } = useSessionText(run, session, tab)
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset the selection when another run is opened
  useEffect(() => {
    setSeq(undefined)
    setError(undefined)
  }, [run.id])
  // biome-ignore lint/correctness/useExhaustiveDependencies: keep the terminal scrolled to the bottom as text arrives
  useEffect(() => {
    const el = screenRef.current
    if (el && tab === 'screen') el.scrollTop = el.scrollHeight
  }, [text, tab])

  const active = run.status === 'running' || run.status === 'needs_human'
  const act = (f: () => Promise<unknown>) => () => {
    setError(undefined)
    f().catch((e: Error) => setError(e.message))
  }
  const agentLabel = (id: Session['agent']) => meta.agents.find((a) => a.id === id)?.label ?? id
  const canTalk = active && !!session?.terminal && !session.endedAt

  return (
    <div className="flex h-full flex-col">
      <header className="border-b border-ink-800 px-6 pt-5 pb-4">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <StatusPill status={run.status} />
              <span className="font-mono text-[11px] text-ink-500">{run.id}</span>
              {run.reworks > 0 && (
                <span className="font-mono text-[11px] text-amber-400">
                  {t.rework} ×{run.reworks}
                </span>
              )}
            </div>
            <h2 className="mt-2 truncate text-lg font-semibold text-ink-100">{run.title}</h2>
            <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-[12px] text-ink-400">
              <div className="flex gap-1.5">
                <dt className="text-ink-500">{t.branch}</dt>
                <dd className="font-mono text-ink-300">{run.branch}</dd>
              </div>
              <div className="flex min-w-0 gap-1.5">
                <dt className="text-ink-500">{t.worktree}</dt>
                <dd className="truncate font-mono text-ink-300">{run.worktree}</dd>
              </div>
              {run.input.issue && (
                <div className="flex gap-1.5">
                  <dt className="text-ink-500">{t.fromIssue}</dt>
                  <dd>
                    <a
                      className="text-signal hover:underline"
                      href={run.input.issue.url}
                      target="_blank"
                      rel="noreferrer"
                    >
                      #{run.input.issue.number}
                    </a>
                  </dd>
                </div>
              )}
              {run.prUrl && (
                <div className="flex gap-1.5">
                  <dt className="text-ink-500">{t.pullRequest}</dt>
                  <dd>
                    <a
                      className="text-signal hover:underline"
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
          <div className="flex shrink-0 gap-2">
            {(active || run.status === 'queued') && (
              <Button onClick={act(() => api.cancel(run.id))}>{t.cancel}</Button>
            )}
            {(run.status === 'failed' || run.status === 'cancelled') && (
              <Button tone="primary" onClick={act(() => api.retry(run.id))}>
                {t.retry}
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
          <p className="mt-3 rounded-md border border-rose-900/70 bg-rose-950/30 px-3 py-2 text-[12px] text-rose-300">
            {fmt(run.error)}
          </p>
        )}
        <div className="mt-4">
          <StageTrack run={run} stages={meta.stages} />
        </div>
        <div className="mt-2">
          <ErrorNote error={error} />
        </div>
      </header>

      <div className="grid min-h-0 flex-1 grid-cols-[15rem_minmax(0,1fr)]">
        <aside className="min-h-0 overflow-y-auto border-r border-ink-800 p-3">
          <h3 className="px-1 pb-2 text-[11px] font-semibold tracking-wider text-ink-500 uppercase">
            {t.sessions}
          </h3>
          <ul className="space-y-1">
            {run.sessions.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setSeq(s.seq)}
                  className={cx(
                    'w-full rounded-md border px-2.5 py-2 text-left transition-colors',
                    session?.id === s.id
                      ? 'border-ink-600 bg-ink-800'
                      : 'border-transparent hover:bg-ink-850',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium text-ink-100">
                      <span className="mr-1.5 font-mono text-[11px] text-ink-500">{s.seq}</span>
                      {stage(s.stage)}
                    </span>
                    <span
                      className={cx(
                        'font-mono text-[10px]',
                        s.status === 'ok' &&
                          (['PASS', 'DONE', 'CLEAR'].includes(s.verdict ?? '')
                            ? 'text-emerald-400'
                            : 'text-amber-400'),
                        s.status === 'running' && 'text-sky-400',
                        s.status === 'needs_human' && 'text-amber-400',
                        (s.status === 'failed' || s.status === 'cancelled') && 'text-rose-400',
                      )}
                    >
                      {s.verdict ?? s.status}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-1.5 text-[11px] text-ink-500">
                    <AgentChip agent={s.agent} label={agentLabel(s.agent)} />
                    <span className="truncate">{role(s.role)}</span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
          <h3 className="px-1 pt-5 pb-2 text-[11px] font-semibold tracking-wider text-ink-500 uppercase">
            {t.log}
          </h3>
          <ol className="space-y-1.5 px-1">
            {run.log
              .slice(-60)
              .reverse()
              .map((l) => (
                <li key={`${l.at}-${l.msg.key}`} className="text-[11px] leading-snug">
                  <span className="font-mono text-ink-600">
                    {new Date(l.at).toLocaleTimeString(locale === 'zh' ? 'zh-CN' : 'en-GB')}
                  </span>{' '}
                  <span
                    className={cx(
                      l.level === 'error' && 'text-rose-300',
                      l.level === 'warn' && 'text-amber-300',
                      l.level === 'info' && 'text-ink-300',
                    )}
                  >
                    {fmt(l.msg)}
                  </span>
                </li>
              ))}
          </ol>
        </aside>

        <section className="flex min-h-0 flex-col">
          {session ? (
            <>
              <div className="flex items-center justify-between gap-3 border-b border-ink-800 px-4 py-2">
                <div className="flex gap-1">
                  {(['screen', 'brief', 'result'] as const).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setTab(k)}
                      className={cx(
                        'rounded-md px-2.5 py-1 text-[12px] font-medium',
                        tab === k ? 'bg-ink-800 text-ink-100' : 'text-ink-400 hover:text-ink-200',
                      )}
                    >
                      {t[k]}
                      {k === 'screen' && (
                        <span className={cx('ml-1.5 text-[10px]', live ? 'text-sky-400' : 'text-ink-600')}>
                          {live ? `● ${t.live}` : t.transcript}
                        </span>
                      )}
                    </button>
                  ))}
                </div>
                {session.terminal && (
                  <div className="flex items-center gap-2 text-[11px] text-ink-500">
                    {t.attachHint} <Copyable text={`hc attach ${session.terminal}`} />
                  </div>
                )}
              </div>
              <pre
                ref={screenRef}
                className="min-h-0 flex-1 overflow-auto bg-ink-950 px-4 py-3 font-mono text-[12px] leading-[1.45] whitespace-pre-wrap text-ink-200"
              >
                {text || '—'}
              </pre>
              {canTalk && (
                <form
                  className="flex items-center gap-2 border-t border-ink-800 bg-ink-900 px-4 py-2.5"
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (!message.trim()) return
                    act(() => api.send(run.id, { text: message }).then(() => setMessage('')))()
                  }}
                >
                  <Input
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder={t.sendPlaceholder}
                  />
                  <Button type="submit" tone="primary">
                    {t.send}
                  </Button>
                  <Button onClick={act(() => api.send(run.id, { keys: ['enter'] }))}>{t.pressEnter}</Button>
                  <Button onClick={act(() => api.send(run.id, { keys: ['esc'] }))}>{t.pressEsc}</Button>
                </form>
              )}
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center text-[13px] text-ink-500">
              {t.loading}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
