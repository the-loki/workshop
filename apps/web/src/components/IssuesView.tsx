import type { GithubIssue, Project, StageId } from '@factory/shared'
import { STAGE_ORDER } from '@factory/shared'
import { useCallback, useEffect, useState } from 'react'
import { api } from '../api.ts'
import { useI18n } from '../i18n.tsx'
import { Button, Empty, ErrorNote, Input, Select } from './ui.tsx'

export function IssuesView({ project, onOpenRun }: { project: Project; onOpenRun(id: string): void }) {
  const { t, stage } = useI18n()
  const [issues, setIssues] = useState<GithubIssue[]>()
  const [label, setLabel] = useState('')
  const [error, setError] = useState<string>()
  const [starts, setStarts] = useState<Record<number, StageId | ''>>({})

  const load = useCallback(() => {
    if (!project.github) return
    setError(undefined)
    setIssues(undefined)
    api
      .issues(project.id, label.trim() || undefined)
      .then(setIssues)
      .catch((e: Error) => {
        setError(e.message)
        setIssues([])
      })
  }, [project.id, project.github, label])

  // biome-ignore lint/correctness/useExhaustiveDependencies: load when the project changes; the label filter applies on Enter or Refresh
  useEffect(load, [project.id])

  if (!project.github) return <Empty>{t.issuesNoRepo}</Empty>

  return (
    <div className="h-full overflow-y-auto">
      <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-ink-800 bg-ink-950/90 px-6 py-3 backdrop-blur">
        <span className="font-mono text-[12px] text-ink-400">{project.github}</span>
        <div className="ml-auto flex items-center gap-2">
          <Input
            className="w-44"
            placeholder={t.labelFilter}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && load()}
          />
          <Button onClick={load}>{t.refresh}</Button>
        </div>
      </div>
      <div className="space-y-2 p-6">
        <ErrorNote error={error} />
        {!issues && <Empty>{t.loading}</Empty>}
        {issues?.length === 0 && !error && <Empty>{t.noIssues}</Empty>}
        {issues?.map((i) => (
          <article key={i.number} className="rounded-lg border border-ink-800 bg-ink-900 p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0">
                <a
                  href={i.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[14px] font-medium text-ink-100 hover:text-signal"
                >
                  <span className="mr-1.5 font-mono text-ink-500">#{i.number}</span>
                  {i.title}
                </a>
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-500">
                  <span>@{i.author}</span>
                  {i.labels.map((l) => (
                    <span key={l} className="rounded-full border border-ink-700 px-1.5 text-ink-300">
                      {l}
                    </span>
                  ))}
                </div>
                {i.body && <p className="mt-2 line-clamp-2 text-[12px] text-ink-400">{i.body}</p>}
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {i.runId ? (
                  <Button onClick={() => onOpenRun(i.runId as string)}>{t.openRun}</Button>
                ) : (
                  <>
                    <Select
                      className="w-32"
                      value={starts[i.number] ?? ''}
                      onChange={(e) => setStarts({ ...starts, [i.number]: e.target.value as StageId | '' })}
                      aria-label={t.startStage}
                    >
                      <option value="">{t.startAuto}</option>
                      {STAGE_ORDER.filter((s) => s !== 'deliver').map((s) => (
                        <option key={s} value={s}>
                          {stage(s)}
                        </option>
                      ))}
                    </Select>
                    <Button
                      tone="primary"
                      onClick={() =>
                        api
                          .createRun(project.id, {
                            issueNumber: i.number,
                            startStage: starts[i.number] || undefined,
                          })
                          .then((run) => onOpenRun(run.id))
                          .catch((e: Error) => setError(e.message))
                      }
                    >
                      {t.dispatch}
                    </Button>
                  </>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  )
}
