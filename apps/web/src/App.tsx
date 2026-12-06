import type { Project } from '@factory/shared'
import { useEffect, useState } from 'react'
import { type Meta, reload, useFactory } from './api.ts'
import { IssuesView } from './components/IssuesView.tsx'
import { NewRunModal, RoleSummary, RunsView } from './components/RunsView.tsx'
import { AddProjectModal, GlobalSettingsModal, ProjectSettings } from './components/Settings.tsx'
import { Button, cx, Empty } from './components/ui.tsx'
import { useI18n } from './i18n.tsx'

type Tab = 'runs' | 'issues' | 'project'
const PROJECT_KEY = 'factory.project'

function LanguageSwitch() {
  const { locale, setLocale, t } = useI18n()
  return (
    <fieldset
      className="flex items-center gap-1 rounded-md border border-ink-800 p-0.5"
      aria-label={t.language}
    >
      {(['en', 'zh'] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => setLocale(l)}
          className={cx(
            'flex-1 rounded px-2 py-1 text-[12px] font-medium',
            locale === l ? 'bg-ink-800 text-ink-100' : 'text-ink-500 hover:text-ink-300',
          )}
        >
          {l === 'en' ? 'EN' : '中文'}
        </button>
      ))}
    </fieldset>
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

  if (!state.ready || !state.meta || !state.settings) return <Empty>{t.loading}</Empty>
  const meta = state.meta as Meta
  const settings = state.settings

  const openRun = (id: string) => {
    setRunId(id)
    setTab('runs')
  }

  return (
    <div className="grid h-full grid-cols-[15rem_minmax(0,1fr)]">
      <nav className="flex min-h-0 flex-col border-r border-ink-800 bg-ink-900">
        <div className="px-4 pt-5 pb-4">
          <div className="flex items-center gap-2">
            <span className="grid h-6 w-6 place-items-center rounded bg-signal font-mono text-[12px] font-bold text-ink-950">
              ▸
            </span>
            <span className="text-[15px] font-semibold tracking-tight text-ink-100">{t.appName}</span>
          </div>
          <p className="mt-1 text-[11px] text-ink-500">{t.tagline}</p>
        </div>
        <div className="px-4 pb-1.5 text-[11px] font-semibold tracking-wider text-ink-500 uppercase">
          {t.projects}
        </div>
        <ul className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2">
          {state.projects.map((p) => {
            const runs = state.runs.filter((r) => r.projectId === p.id)
            const active = runs.filter((r) => r.status === 'running' || r.status === 'needs_human').length
            const human = runs.some((r) => r.status === 'needs_human')
            return (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => {
                    setProjectId(p.id)
                    setRunId(undefined)
                  }}
                  className={cx(
                    'w-full rounded-md px-2.5 py-2 text-left',
                    p.id === project?.id ? 'bg-ink-800' : 'hover:bg-ink-850',
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate text-[13px] font-medium text-ink-100">{p.name}</span>
                    {active > 0 && (
                      <span
                        className={cx(
                          'flex items-center gap-1 font-mono text-[10px]',
                          human ? 'text-amber-400' : 'text-sky-400',
                        )}
                      >
                        <span className="live-dot h-1.5 w-1.5 rounded-full bg-current" />
                        {active}
                      </span>
                    )}
                  </div>
                  <div className="truncate font-mono text-[10px] text-ink-500">{p.github ?? p.repoPath}</div>
                </button>
              </li>
            )
          })}
        </ul>
        <div className="space-y-2 border-t border-ink-800 p-3">
          <Button className="w-full justify-center" onClick={() => setModal('add')}>
            + {t.addProject}
          </Button>
          <Button className="w-full justify-center" onClick={() => setModal('settings')}>
            {t.globalSettings}
          </Button>
          <LanguageSwitch />
        </div>
      </nav>

      <main className="flex min-h-0 flex-col">
        {project ? (
          <>
            <header className="flex items-center gap-6 border-b border-ink-800 px-6 py-3">
              <div className="min-w-0">
                <h1 className="truncate text-[15px] font-semibold text-ink-100">{project.name}</h1>
                <div className="mt-1">
                  <RoleSummary roles={{ ...settings.roles, ...project.roles }} />
                </div>
              </div>
              <div className="ml-auto flex items-center gap-1 rounded-lg border border-ink-800 p-0.5">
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
                      'rounded-md px-3 py-1 text-[13px] font-medium',
                      tab === k ? 'bg-ink-800 text-ink-100' : 'text-ink-400 hover:text-ink-200',
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <Button tone="primary" onClick={() => setModal('new')}>
                + {t.newRun}
              </Button>
            </header>
            <div className="min-h-0 flex-1">
              {tab === 'runs' && (
                <RunsView project={project} state={state} selected={runId} onSelect={setRunId} />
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
          <Empty>{t.noProjects}</Empty>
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
