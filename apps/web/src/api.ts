import type {
  AgentId,
  AgentInfo,
  GithubIssue,
  Project,
  RoleId,
  Run,
  ServerEvent,
  Settings,
  StageId,
} from '@factory/shared'
import { useEffect, useSyncExternalStore } from 'react'

const BASE = import.meta.env.VITE_FACTORY_API ?? ''

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}/api${path}`, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await res.json()
  if (!res.ok) throw new Error((data as { error?: string }).error ?? res.statusText)
  return data as T
}

export interface StageMeta {
  id: StageId
  role: RoleId | null
  skill?: string
  verdicts: string[]
}

export interface Meta {
  agents: AgentInfo[]
  stages: StageMeta[]
  home: string
  skillsDir: string
}

export const api = {
  meta: (refresh = false) => call<Meta>('GET', `/meta${refresh ? '?refresh=1' : ''}`),
  state: () => call<{ settings: Settings; projects: Project[]; runs: Run[] }>('GET', '/state'),
  saveSettings: (s: Partial<Settings>) => call<Settings>('PUT', '/settings', s),
  addProject: (p: Partial<Project>) => call<Project>('POST', '/projects', p),
  saveProject: (id: string, p: Partial<Project> | Record<string, unknown>) =>
    call<Project>('PUT', `/projects/${id}`, p),
  removeProject: (id: string) => call('DELETE', `/projects/${id}`),
  issues: (id: string, label?: string) =>
    call<GithubIssue[]>('GET', `/projects/${id}/issues${label ? `?label=${encodeURIComponent(label)}` : ''}`),
  createRun: (
    projectId: string,
    body: {
      title?: string
      request?: string
      issueNumber?: number
      startStage?: StageId
      roles?: Partial<Record<RoleId, AgentId>>
    },
  ) => call<Run>('POST', `/projects/${projectId}/runs`, body),
  cancel: (id: string) => call('POST', `/runs/${id}/cancel`),
  retry: (id: string) => call('POST', `/runs/${id}/retry`),
  removeRun: (id: string) => call('DELETE', `/runs/${id}`),
  screen: (id: string, seq: number) =>
    call<{ live: boolean; text: string }>('GET', `/runs/${id}/sessions/${seq}/screen`),
  file: (id: string, seq: number, name: 'brief' | 'result') =>
    call<{ text: string }>('GET', `/runs/${id}/sessions/${seq}/file/${name}`),
  send: (id: string, body: { text?: string; keys?: string[] }) => call('POST', `/runs/${id}/send`, body),
}

// A tiny external store: the whole factory state, kept fresh by server-sent events.
export interface FactoryState {
  ready: boolean
  meta?: Meta
  settings?: Settings
  projects: Project[]
  runs: Run[]
}

let state: FactoryState = { ready: false, projects: [], runs: [] }
const listeners = new Set<() => void>()

function set(patch: Partial<FactoryState>) {
  state = { ...state, ...patch }
  for (const l of listeners) l()
}

export async function reload() {
  const [meta, s] = await Promise.all([api.meta(), api.state()])
  set({ ready: true, meta, settings: s.settings, projects: s.projects, runs: s.runs })
}

async function reloadState() {
  const s = await api.state()
  set({ settings: s.settings, projects: s.projects, runs: s.runs })
}

function onEvent(e: ServerEvent) {
  if (e.type === 'run') {
    const i = state.runs.findIndex((r) => r.id === e.run.id)
    const runs = i === -1 ? [e.run, ...state.runs] : state.runs.map((r) => (r.id === e.run.id ? e.run : r))
    set({ runs })
  } else if (e.type === 'run-removed') {
    set({ runs: state.runs.filter((r) => r.id !== e.id) })
  } else {
    void reloadState()
  }
}

let source: EventSource | undefined

function connect() {
  if (source) return
  source = new EventSource(`${BASE}/api/events`)
  source.onmessage = (ev) => onEvent(JSON.parse(ev.data) as ServerEvent)
  // After a reconnect, resync everything we may have missed.
  source.onopen = () => void reload()
}

export function useFactory(): FactoryState {
  useEffect(connect, [])
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}
