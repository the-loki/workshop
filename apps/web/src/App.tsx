import type { Project } from '@factory/shared'
import { useEffect, useState } from 'react'
import { type Meta, reload, useFactory } from './api.ts'
import { IssuesView } from './components/IssuesView.tsx'
import { NewRunModal, RunsView } from './components/RunsView.tsx'
import { AddProjectModal, GlobalSettingsModal, ProjectSettings } from './components/Settings.tsx'
import { AgentChip, Button, cx, Empty, SectionLabel } from './components/ui.tsx'
import { useI18n } from './i18n.tsx'
import { THEMES, useTheme } from './theme.tsx'

type Tab = 'runs' | 'issues' | 'project'
const PROJECT_KEY = 'factory.project'

/** The mark: a route that loops back, as the pipeline does. */
function Mark() {
  return (
    <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden="true">
      <rect width="32" height="32" rx="9" className="fill-accent" />
      <path
        d="M8 11.5h10.5a4.5 4.5 0 0 1 0 9H13"
        fill="none"
        strokeWidth="2.4"
        strokeLinecap="round"
        className="stroke-accent-fg"
      />
      <path
        d="M15.5 17.5 12.5 20.5l3 3"
        fill="none"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-accent-fg"
      />
      <circle cx="8" cy="11.5" r="2.2" className="fill-accent-fg" />
    </svg>
  )
}

function ThemePicker() {
  const { theme, setTheme } = useTheme()
  const { locale, t } = useI18n()
  return (
    <div>
      <SectionLabel>{t.theme}</SectionLabel>
      <div className="mt-2 flex gap-1.5">
        {THEMES.map((th) => (
          <button
            key={th.id}
            type="button"
            title={th.label[locale]}
            aria-label={th.label[locale]}
            onClick={() => setTheme(th.id)}
            className={cx(
              'relative h-7 flex-1 overflow-hidden rounded-md border transition-all',
              theme.id === th.id
                ? 'border-accent ring-2 ring-accent/30'
                : 'border-line-strong hover:border-subtle',
            )}
            style={{ background: th.swatch[0] }}
          >
            <span
              className="absolute inset-x-1.5 top-1.5 h-1.5 rounded-sm"
              style={{ background: th.swatch[1] }}
            />
            <span
              className="absolute bottom-1.5 left-1.5 h-1.5 w-3 rounded-sm"
              style={{ background: th.swatch[2] }}
            />
          </button>
        ))}
      </div>
      <p className="mt-1.5 text-[11px] text-subtle">{theme.label[locale]}</p>
    </div>
  )
}

function LanguageSwitch() {
  const { locale, setLocale, t } = useI18n()
  return (
    <fieldset className="flex rounded-lg border border-line p-0.5" aria-label={t.language}>
      {(['en', 'zh'] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLocale(l)}
          className={cx(
            'flex-1 rounded-md py-1 text-[12px] font-medium transition-colors',
            locale === l ? 'bg-panel-2 text-fg' : 'text-subtle hover:text-fg',
          )}
        >
          {l === 'en' ? 'English' : '中文'}
        </button>
      ))}
    </fieldset>
  )
}

function initials(name: string): string {
  return (
    name
      .replace(/[^\p{L}\p{N}]+/gu, ' ')
      .trim()
      .slice(0, 2)
      .toUpperCase() || '·'
  )
}

export function App() {
  const state = useFactory()
  const { t } = useI18n()
  const [projectId, setProjectId] = useState(() => localStorage.getItem(PROJECT_KEY) ?? '')
  const [tab, setTab] = useState<Tab>('runs')
  const [runId, setRunId] = useState<string>()
  const [modal, setModal] = useState<'new' | 'add' | 'settings'>()

  useEffect(() => {
    void reload()
  }, [])

  const project: Project | undefined = state.projects.find((p) => p.id === projectId) ?? state.projects[0]
  useEffect(() => {
    if (project) localStorage.setItem(PROJECT_KEY, project.id)
  }, [project])

  if (!state.ready || !state.meta || !state.settings) return <Empty title={t.loading} />
  const meta = state.meta as Meta
  const settings = state.settings
  const roles = project ? { ...settings.roles, ...project.roles } : settings.roles
  const projectRuns = project ? state.runs.filter((r) => r.projectId === project.id) : []
  const activeRuns = projectRuns.filter((r) => r.status === 'running' || r.status === 'needs_human').length

  const openRun = (id: string) => {
    setRunId(id)
    setTab('runs')
  }

  return (
    <div className="grid h-full grid-cols-[16.5rem_minmax(0,1fr)]">
      <nav className="flex min-h-0 flex-col border-r border-line bg-panel">
        <div className="flex items-center gap-3 px-5 pt-6 pb-6">
          <Mark />
          <div className="min-w-0">
            <div className="font-display text-[22px] leading-none text-fg">{t.appName}</div>
            <div className="mt-1 font-mono text-[10px] tracking-[0.16em] text-subtle uppercase">
              {t.tagline}
            </div>
          </div>
        </div>

        <div className="flex items-center justify-between px-5 pb-2">
          <SectionLabel>{t.projects}</SectionLabel>
          <button
            type="button"
            onClick={() => setModal('add')}
            className="grid h-6 w-6 place-items-center rounded-md text-subtle hover:bg-panel-2 hover:text-fg"
            title={t.addProject}
            aria-label={t.addProject}
          >
            +
          </button>
        </div>
        <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3">
          {state.projects.map((p) => {
            const runs = state.runs.filter((r) => r.projectId === p.id)
            const active = runs.filter((r) => r.status === 'running' || r.status === 'needs_human').length
            const human = runs.some((r) => r.status === 'needs_human')
            const selected = p.id === project?.id
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => {
                    setProjectId(p.id)
                    setRunId(undefined)
                  }}
                  className={cx(
                    'group flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors',
                    selected ? 'bg-panel-2' : 'hover:bg-panel-2/60',
                  )}
                >
                  <span
                    className={cx(
                      'grid h-8 w-8 shrink-0 place-items-center rounded-lg border font-mono text-[11px] font-semibold',
                      selected
                        ? 'border-accent/50 bg-accent/12 text-accent'
                        : 'border-line-strong text-muted',
                    )}
                  >
                    {initials(p.name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13.5px] font-medium text-fg">{p.name}</span>
                      {active > 0 && (
                        <span
                          className={cx(
                            'flex items-center gap-1 font-mono text-[10px]',
                            human ? 'text-warn' : 'text-info',
                          )}
                        >
                          <span className="live-dot h-1.5 w-1.5 rounded-full bg-current" />
                          {active}
                        </span>
                      )}
                    </span>
                    <span className="block truncate font-mono text-[10.5px] text-subtle">
                      {p.github ?? p.repoPath}
                    </span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>

        <div className="space-y-4 border-t border-line p-5">
          <ThemePicker />
          <LanguageSwitch />
          <Button className="w-full" onClick={() => setModal('settings')}>
            ⚙ {t.globalSettings}
          </Button>
        </div>
      </nav>

      <main className="flex min-h-0 flex-col">
        {project ? (
          <>
            <header className="flex items-end gap-8 border-b border-line px-8 pt-5">
              <div className="min-w-0 pb-3.5">
                <div className="flex items-baseline gap-3">
                  <h1 className="truncate font-display text-[30px] leading-none text-fg">{project.name}</h1>
                  <span className="font-mono text-[11px] text-subtle">
                    {t.runsCount(projectRuns.length)}
                    {activeRuns > 0 && <span className="text-info"> · {t.activeCount(activeRuns)}</span>}
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                  {(['designer', 'planner', 'implementer', 'tester', 'reviewer'] as const).map((r) => (
                    <span key={r} className="flex items-center gap-1.5 text-[11.5px] text-muted">
                      <RoleName id={r} />
                      <AgentChip agent={roles[r]} />
                    </span>
                  ))}
                </div>
              </div>
              <div className="ml-auto flex items-end gap-6">
                <div className="flex gap-6">
                  {(
                    [
                      ['runs', t.tabRuns],
                      ['issues', t.tabIssues],
                      ['project', t.tabProject],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setTab(k)}
                      className={cx(
                        '-mb-px border-b-2 pb-3.5 text-[13.5px] font-medium transition-colors',
                        tab === k ? 'border-accent text-fg' : 'border-transparent text-subtle hover:text-fg',
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="pb-3">
                  <Button tone="primary" onClick={() => setModal('new')}>
                    + {t.newRun}
                  </Button>
                </div>
              </div>
            </header>
            <div className="min-h-0 flex-1">
              {tab === 'runs' && (
                <RunsView
                  project={project}
                  state={state}
                  selected={runId}
                  onSelect={setRunId}
                  onNew={() => setModal('new')}
                />
              )}
              {tab === 'issues' && <IssuesView key={project.id} project={project} onOpenRun={openRun} />}
              {tab === 'project' && (
                <ProjectSettings
                  key={project.id}
                  project={project}
                  meta={meta}
                  settings={settings}
                  onRemoved={() => setProjectId('')}
                />
              )}
            </div>
          </>
        ) : (
          <Empty title={t.noProjectsTitle}>
            <p>{t.noProjects}</p>
            <Button tone="primary" className="mt-4" onClick={() => setModal('add')}>
              + {t.addProject}
            </Button>
          </Empty>
        )}
      </main>

      {modal === 'new' && project && (
        <NewRunModal
          project={project}
          meta={meta}
          defaults={settings.roles}
          onClose={() => setModal(undefined)}
          onCreated={(run) => {
            setModal(undefined)
            openRun(run.id)
          }}
        />
      )}
      {modal === 'add' && (
        <AddProjectModal
          onClose={() => setModal(undefined)}
          onAdded={(p) => {
            setModal(undefined)
            setProjectId(p.id)
            setTab('project')
          }}
        />
      )}
      {modal === 'settings' && (
        <GlobalSettingsModal meta={meta} settings={settings} onClose={() => setModal(undefined)} />
      )}
    </div>
  )
}

function RoleName({ id }: { id: 'designer' | 'planner' | 'implementer' | 'tester' | 'reviewer' }) {
  const { role } = useI18n()
  return <>{role(id)}</>
}
