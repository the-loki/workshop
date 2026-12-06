import type { AgentId, Locale, Project, RoleId, Settings } from '@factory/shared'
import { ROLE_IDS } from '@factory/shared'
import { useState } from 'react'
import { api, type Meta } from '../api.ts'
import { useI18n } from '../i18n.tsx'
import { AgentChip, Button, ErrorNote, Field, Input, Modal, Select, Toggle } from './ui.tsx'

function useSave() {
  const [error, setError] = useState<string>()
  const [saved, setSaved] = useState(false)
  const run = (f: () => Promise<unknown>) => {
    setError(undefined)
    f()
      .then(() => {
        setSaved(true)
        setTimeout(() => setSaved(false), 1500)
      })
      .catch((e: Error) => setError(e.message))
  }
  return { error, saved, run }
}

export function ProjectSettings({
  project,
  meta,
  settings,
  onRemoved,
}: {
  project: Project
  meta: Meta
  settings: Settings
  onRemoved(): void
}) {
  const { t, role } = useI18n()
  const [p, setP] = useState(project)
  const save = useSave()
  const agentLabel = (id: AgentId) => meta.agents.find((a) => a.id === id)?.label ?? id

  return (
    <div className="h-full overflow-y-auto">
      <form
        className="mx-auto max-w-2xl space-y-6 p-8"
        onSubmit={(e) => {
          e.preventDefault()
          save.run(() =>
            api.saveProject(project.id, {
              ...p,
              maxConcurrentRuns: p.maxConcurrentRuns ?? null,
            }),
          )
        }}
      >
        <div className="grid grid-cols-2 gap-4">
          <Field label={t.name}>
            <Input value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} />
          </Field>
          <Field label={t.baseBranch}>
            <Input value={p.baseBranch} onChange={(e) => setP({ ...p, baseBranch: e.target.value })} />
          </Field>
        </div>
        <Field label={t.repoPath}>
          <Input value={p.repoPath} disabled className="font-mono" />
        </Field>
        <Field label={t.github} hint={t.githubHint}>
          <Input
            className="font-mono"
            value={p.github ?? ''}
            onChange={(e) => setP({ ...p, github: e.target.value })}
          />
        </Field>
        <Field label={t.tracker}>
          <Select
            value={p.tracker}
            onChange={(e) => setP({ ...p, tracker: e.target.value as Project['tracker'] })}
          >
            <option value="local">{t.trackerLocal}</option>
            <option value="github">{t.trackerGithub}</option>
          </Select>
        </Field>
        <div className="space-y-3">
          <Toggle checked={p.autoPR} onChange={(v) => setP({ ...p, autoPR: v })} label={t.autoPR} />
          <div className="flex items-center gap-3">
            <Toggle
              checked={p.intake.enabled}
              onChange={(v) => setP({ ...p, intake: { ...p.intake, enabled: v } })}
              label={t.intake}
            />
            <Input
              className="w-36 font-mono"
              value={p.intake.label}
              onChange={(e) => setP({ ...p, intake: { ...p.intake, label: e.target.value } })}
            />
          </div>
        </div>
        <Field label={t.concurrency} hint={t.concurrencyHint}>
          <Input
            type="number"
            min={1}
            className="w-28"
            placeholder={String(settings.maxConcurrentRuns)}
            value={p.maxConcurrentRuns ?? ''}
            onChange={(e) =>
              setP({ ...p, maxConcurrentRuns: e.target.value === '' ? undefined : Number(e.target.value) })
            }
          />
        </Field>
        <fieldset>
          <legend className="mb-2 text-[12px] font-medium text-ink-300">{t.roleOverrides}</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {ROLE_IDS.map((r) => (
              <label key={r} className="space-y-1">
                <span className="text-[11px] text-ink-400">{role(r)}</span>
                <Select
                  value={p.roles?.[r] ?? ''}
                  onChange={(e) => {
                    const roles = { ...p.roles }
                    if (e.target.value) roles[r] = e.target.value as AgentId
                    else delete roles[r]
                    setP({ ...p, roles })
                  }}
                >
                  <option value="">
                    {t.inherit} ({agentLabel(settings.roles[r])})
                  </option>
                  {meta.agents.map((a) => (
                    <option key={a.id} value={a.id} disabled={!a.installed}>
                      {a.label}
                    </option>
                  ))}
                </Select>
              </label>
            ))}
          </div>
        </fieldset>
        <ErrorNote error={save.error} />
        <div className="flex items-center justify-between border-t border-ink-800 pt-5">
          <Button
            tone="danger"
            onClick={() =>
              confirm(t.confirmRemoveProject) && save.run(() => api.removeProject(project.id).then(onRemoved))
            }
          >
            {t.removeProject}
          </Button>
          <Button type="submit" tone="primary">
            {save.saved ? t.saved : t.save}
          </Button>
        </div>
      </form>
    </div>
  )
}

export function GlobalSettingsModal({
  meta,
  settings,
  onClose,
}: {
  meta: Meta
  settings: Settings
  onClose(): void
}) {
  const { t, role } = useI18n()
  const [s, setS] = useState(settings)
  const save = useSave()
  const num = (
    k: 'maxConcurrentRuns' | 'maxWayfinderSessions' | 'maxReworks' | 'stageTimeoutMin',
    label: string,
  ) => (
    <Field label={label}>
      <Input
        type="number"
        min={0}
        value={s[k]}
        onChange={(e) => setS({ ...s, [k]: Number(e.target.value) })}
      />
    </Field>
  )

  return (
    <Modal title={t.globalSettings} onClose={onClose} wide>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault()
          save.run(() => api.saveSettings(s))
        }}
      >
        <fieldset>
          <legend className="mb-2 text-[12px] font-medium text-ink-300">{t.defaultRoles}</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {ROLE_IDS.map((r: RoleId) => (
              <label key={r} className="space-y-1">
                <span className="text-[11px] text-ink-400">{role(r)}</span>
                <Select
                  value={s.roles[r]}
                  onChange={(e) => setS({ ...s, roles: { ...s.roles, [r]: e.target.value as AgentId } })}
                >
                  {meta.agents.map((a) => (
                    <option key={a.id} value={a.id} disabled={!a.installed}>
                      {a.label}
                    </option>
                  ))}
                </Select>
              </label>
            ))}
          </div>
        </fieldset>
        <Field label={t.agentLanguage}>
          <Select
            value={s.agentLanguage}
            onChange={(e) => setS({ ...s, agentLanguage: e.target.value as Locale })}
          >
            <option value="en">English</option>
            <option value="zh">中文</option>
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-4">
          {num('maxConcurrentRuns', t.concurrency)}
          {num('maxWayfinderSessions', t.maxWayfinder)}
          {num('maxReworks', t.maxReworks)}
          {num('stageTimeoutMin', t.stageTimeout)}
        </div>
        <Toggle checked={s.autoTrust} onChange={(v) => setS({ ...s, autoTrust: v })} label={t.autoTrust} />
        <div>
          <h3 className="mb-2 text-[12px] font-medium text-ink-300">{t.agents}</h3>
          <ul className="divide-y divide-ink-800 rounded-md border border-ink-800">
            {meta.agents.map((a) => (
              <li key={a.id} className="flex items-center justify-between px-3 py-2 text-[12px]">
                <span className="flex items-center gap-2">
                  <AgentChip agent={a.id} label={a.label} />
                  <span className="font-mono text-ink-500">{a.bin.split('/').at(-1)}</span>
                </span>
                <span className={a.installed ? 'font-mono text-ink-400' : 'text-rose-400'}>
                  {a.installed ? a.version : t.notInstalled}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <ErrorNote error={save.error} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{t.close}</Button>
          <Button type="submit" tone="primary">
            {save.saved ? t.saved : t.save}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

export function AddProjectModal({ onClose, onAdded }: { onClose(): void; onAdded(p: Project): void }) {
  const { t } = useI18n()
  const [repoPath, setRepoPath] = useState('')
  const [name, setName] = useState('')
  const [error, setError] = useState<string>()
  return (
    <Modal title={t.addProject} onClose={onClose}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          api
            .addProject({ repoPath, name })
            .then(onAdded)
            .catch((err: Error) => setError(err.message))
        }}
      >
        <Field label={t.repoPath} hint={t.repoPathHint}>
          <Input
            autoFocus
            required
            className="font-mono"
            placeholder="/home/me/code/my-app"
            value={repoPath}
            onChange={(e) => setRepoPath(e.target.value)}
          />
        </Field>
        <Field label={t.name}>
          <Input value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <ErrorNote error={error} />
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>{t.close}</Button>
          <Button type="submit" tone="primary" disabled={!repoPath.trim()}>
            {t.create}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
