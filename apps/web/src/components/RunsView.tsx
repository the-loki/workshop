import type { AgentId, Project, RoleId, Run, StageId } from '@factory/shared'
import { ROLE_IDS, STAGE_ORDER } from '@factory/shared'
import { useEffect, useState } from 'react'
import { api, type FactoryState, type Meta } from '../api.ts'
import { useI18n } from '../i18n.tsx'
import { StageBars } from './PipelineGraph.tsx'
import { RunDetail } from './RunDetail.tsx'
import {
  AgentChip,
  agentStyle,
  Button,
  cx,
  Empty,
  ErrorNote,
  Field,
  Input,
  Modal,
  Select,
  StatusBadge,
  TextArea,
} from './ui.tsx'

function Ago({ at }: { at: number }) {
  const { t } = useI18n()
  const [, tick] = useState(0)
  useEffect(() => {
    const i = setInterval(() => tick((n) => n + 1), 30_000)
    return () => clearInterval(i)
  }, [])
  return <>{t.minutesAgo(Math.floor((Date.now() - at) / 60_000))}</>
}

function RunCard({ run, selected, onSelect }: { run: Run; selected: boolean; onSelect(): void }) {
  const { stage } = useI18n()
  const current =
    run.stages.find((s) => s.status === 'running' || s.status === 'needs_human' || s.status === 'failed') ??
    [...run.stages].reverse().find((s) => s.status === 'passed')
  const agents = [...new Set(Object.values(run.roles))]
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cx(
        'w-full rounded-xl border px-4 py-3.5 text-left transition-all',
        selected
          ? 'border-accent/50 bg-panel shadow-[var(--glow)]'
          : 'border-line bg-panel/60 hover:border-line-strong hover:bg-panel',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <StatusBadge status={run.status} />
        <span className="text-[11px] text-subtle">
          <Ago at={run.updatedAt} />
        </span>
      </div>
      <div className="mt-2.5 line-clamp-2 text-[14px] leading-snug font-medium text-fg">
        {run.input.issue && (
          <span className="mr-1.5 font-mono text-[12px] text-subtle">#{run.input.issue.number}</span>
        )}
        {run.title}
      </div>
      <div className="mt-3">
        <StageBars run={run} />
      </div>
      <div className="mt-2.5 flex items-center justify-between text-[11px]">
        <span className="text-muted">
          {current ? stage(current.id) : ' '}
          {run.reworks > 0 && <span className="ml-2 font-mono text-warn">↺{run.reworks}</span>}
        </span>
        <span className="flex -space-x-1">
          {agents.map((a) => (
            <span
              key={a}
              style={agentStyle(a)}
              title={a}
              className="h-3 w-3 rounded-full border-2 border-panel bg-[var(--a)]"
            />
          ))}
        </span>
      </div>
    </button>
  )
}

export function NewRunModal({
  project,
  meta,
  defaults,
  onClose,
  onCreated,
}: {
  project: Project
  meta: Meta
  defaults: Record<RoleId, AgentId>
  onClose(): void
  onCreated(run: Run): void
}) {
  const { t, stage, role } = useI18n()
  const [title, setTitle] = useState('')
  const [request, setRequest] = useState('')
  const [startStage, setStartStage] = useState<StageId>('wayfinder')
  const [roles, setRoles] = useState<Record<RoleId, AgentId>>({ ...defaults, ...project.roles })
  const [error, setError] = useState<string>()
  const [busy, setBusy] = useState(false)

  return (
    <Modal title={t.newRun} onClose={onClose} wide>
      <p className="-mt-1 mb-5 font-mono text-[12px] text-subtle">{project.name}</p>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          setBusy(true)
          api
            .createRun(project.id, { title, request, startStage, roles })
            .then(onCreated)
            .catch((err: Error) => setError(err.message))
            .finally(() => setBusy(false))
        }}
      >
        <Field label={t.request}>
          <TextArea
            required
            autoFocus
            value={request}
            onChange={(e) => setRequest(e.target.value)}
            placeholder={t.requestPlaceholder}
          />
        </Field>
        <div className="grid grid-cols-[1fr_12rem] gap-4">
          <Field label={t.titleOptional}>
            <Input value={title} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label={t.startStage}>
            <Select value={startStage} onChange={(e) => setStartStage(e.target.value as StageId)}>
              {STAGE_ORDER.filter((s) => s !== 'deliver').map((s) => (
                <option key={s} value={s}>
                  {stage(s)}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <fieldset className="rounded-xl border border-line p-4">
          <legend className="px-1.5 text-[12px] font-medium text-muted">{t.roles}</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {ROLE_IDS.map((r) => (
              <label key={r} className="space-y-1.5">
                <span className="flex items-center justify-between text-[11.5px] text-muted">
                  {role(r)} <AgentChip agent={roles[r]} />
                </span>
                <Select
                  value={roles[r]}
                  onChange={(e) => setRoles({ ...roles, [r]: e.target.value as AgentId })}
                >
                  {meta.agents.map((a) => (
                    <option key={a.id} value={a.id} disabled={!a.installed}>
                      {a.label}
                      {a.installed ? '' : ` (${t.notInstalled})`}
                    </option>
                  ))}
                </Select>
              </label>
            ))}
          </div>
        </fieldset>
        <ErrorNote error={error} />
        <div className="flex justify-end gap-2">
          <Button tone="quiet" onClick={onClose}>
            {t.close}
          </Button>
          <Button type="submit" tone="primary" disabled={busy || !request.trim()}>
            {t.create} →
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export function RunsView({
  project,
  state,
  selected,
  onSelect,
  onNew,
}: {
  project: Project
  state: FactoryState
  selected?: string
  onSelect(id: string): void
  onNew(): void
}) {
  const { t } = useI18n()
  const runs = state.runs.filter((r) => r.projectId === project.id)
  const run = runs.find((r) => r.id === selected) ?? runs[0]
  const meta = state.meta as Meta

  return (
    <div className="grid h-full min-h-0 grid-cols-[20rem_minmax(0,1fr)]">
      <div className="min-h-0 space-y-2.5 overflow-y-auto border-r border-line p-4">
        {runs.length === 0 && (
          <Empty title={t.noRunsTitle}>
            <p>{t.noRuns}</p>
            <Button tone="primary" className="mt-4" onClick={onNew}>
              + {t.newRun}
            </Button>
          </Empty>
        )}
        {runs.map((r) => (
          <RunCard key={r.id} run={r} selected={r.id === run?.id} onSelect={() => onSelect(r.id)} />
        ))}
      </div>
      <div className="min-h-0">
        {run ? <RunDetail run={run} meta={meta} /> : <Empty title={t.selectRunTitle}>{t.selectRun}</Empty>}
      </div>
    </div>
  )
}
