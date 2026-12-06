import type { AgentId, Project, RoleId, Run, StageId } from '@factory/shared'
import { ROLE_IDS, STAGE_ORDER } from '@factory/shared'
import { useEffect, useState } from 'react'
import { api, type FactoryState, type Meta } from '../api.ts'
import { useI18n } from '../i18n.tsx'
import { RunDetail } from './RunDetail.tsx'
import { StageBars } from './StageTrack.tsx'
import {
  AgentChip,
  Button,
  cx,
  Empty,
  ErrorNote,
  Field,
  Input,
  Modal,
  Select,
  StatusPill,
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
  const current = run.stages.find(
    (s) => s.status === 'running' || s.status === 'needs_human' || s.status === 'failed',
  )
  return (
    <button
      type="button"
      onClick={onSelect}
      className={cx(
        'w-full rounded-lg border px-3.5 py-3 text-left transition-colors',
        selected ? 'border-signal/60 bg-ink-800' : 'border-ink-800 bg-ink-900 hover:border-ink-700',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <StatusPill status={run.status} />
        <span className="text-[11px] text-ink-500">
          <Ago at={run.updatedAt} />
        </span>
      </div>
      <div className="mt-2 line-clamp-2 text-[13px] font-medium text-ink-100">
        {run.input.issue && <span className="mr-1 font-mono text-ink-500">#{run.input.issue.number}</span>}
        {run.title}
      </div>
      <div className="mt-2.5">
        <StageBars run={run} />
      </div>
      <div className="mt-2 flex items-center justify-between text-[11px] text-ink-500">
        <span>{current ? stage(current.id) : ' '}</span>
        <span className="font-mono">
          {run.reworks > 0 && <span className="mr-2 text-amber-400">↺{run.reworks}</span>}
          {run.id}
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
    <Modal title={`${t.newRun} · ${project.name}`} onClose={onClose} wide>
      <form
        className="space-y-4"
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
        <Field label={t.titleOptional}>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <Field label={t.request}>
          <TextArea
            required
            autoFocus
            value={request}
            onChange={(e) => setRequest(e.target.value)}
            placeholder={t.requestPlaceholder}
          />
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
        <fieldset>
          <legend className="mb-2 text-[12px] font-medium text-ink-300">{t.roles}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {ROLE_IDS.map((r) => (
              <label key={r} className="space-y-1">
                <span className="text-[11px] text-ink-400">{role(r)}</span>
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
        <div className="flex justify-end gap-2 pt-1">
          <Button onClick={onClose}>{t.close}</Button>
          <Button type="submit" tone="primary" disabled={busy || !request.trim()}>
            {t.create}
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
}: {
  project: Project
  state: FactoryState
  selected?: string
  onSelect(id: string): void
}) {
  const { t } = useI18n()
  const runs = state.runs.filter((r) => r.projectId === project.id)
  const run = runs.find((r) => r.id === selected) ?? runs[0]
  const meta = state.meta as Meta

  return (
    <div className="grid h-full min-h-0 grid-cols-[20rem_minmax(0,1fr)]">
      <div className="min-h-0 space-y-2 overflow-y-auto border-r border-ink-800 p-3">
        {runs.length === 0 ? <Empty>{t.noRuns}</Empty> : null}
        {runs.map((r) => (
          <RunCard key={r.id} run={r} selected={r.id === run?.id} onSelect={() => onSelect(r.id)} />
        ))}
      </div>
      <div className="min-h-0">
        {run ? <RunDetail run={run} meta={meta} /> : <Empty>{t.selectRun}</Empty>}
      </div>
    </div>
  )
}

export function RoleSummary({ roles }: { roles: Record<RoleId, AgentId> }) {
  const { role } = useI18n()
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1">
      {ROLE_IDS.map((r) => (
        <span key={r} className="flex items-center gap-1 text-[11px] text-ink-400">
          {role(r)} <AgentChip agent={roles[r]} />
        </span>
      ))}
    </div>
  )
}
