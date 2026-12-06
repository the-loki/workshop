// Persistence: one JSON file written atomically. Plenty for a single-machine tool.
import { EventEmitter } from 'node:events'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Project, Run, ServerEvent, Settings } from '@factory/shared'

export interface State {
  settings: Settings
  projects: Project[]
  runs: Run[]
}

export const DEFAULT_SETTINGS: Settings = {
  roles: { designer: 'claude', planner: 'claude', implementer: 'codex', tester: 'pi', reviewer: 'agy' },
  agentLanguage: 'en',
  maxConcurrentRuns: 2,
  maxWayfinderSessions: 4,
  maxReworks: 2,
  stageTimeoutMin: 90,
  autoTrust: true,
}

export class Store {
  readonly state: State
  readonly events = new EventEmitter()
  private readonly file: string
  private timer: NodeJS.Timeout | undefined

  readonly home: string

  constructor(home: string) {
    this.home = home
    mkdirSync(home, { recursive: true })
    this.file = join(home, 'state.json')
    const loaded: Partial<State> = existsSync(this.file) ? JSON.parse(readFileSync(this.file, 'utf8')) : {}
    this.state = {
      settings: {
        ...DEFAULT_SETTINGS,
        ...loaded.settings,
        roles: { ...DEFAULT_SETTINGS.roles, ...loaded.settings?.roles },
      },
      projects: loaded.projects ?? [],
      runs: loaded.runs ?? [],
    }
    this.events.setMaxListeners(100)
  }

  run(id: string): Run | undefined {
    return this.state.runs.find((r) => r.id === id)
  }

  project(id: string): Project | undefined {
    return this.state.projects.find((p) => p.id === id)
  }

  /** Call after changing a run: persists it and pushes it to clients. */
  touchRun(run: Run): void {
    run.updatedAt = Date.now()
    this.emit({ type: 'run', run })
    this.save()
  }

  emit(e: ServerEvent): void {
    this.events.emit('event', e)
  }

  save(): void {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.flush(), 150)
  }

  flush(): void {
    clearTimeout(this.timer)
    const tmp = `${this.file}.tmp`
    writeFileSync(tmp, JSON.stringify(this.state, null, 2))
    renameSync(tmp, this.file)
  }
}
