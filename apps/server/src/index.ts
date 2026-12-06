// Software-factory server: API, issue intake, and (when built) the web app's static files.
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { serve } from '@hono/node-server'
import { serveStatic } from '@hono/node-server/serve-static'
import { Hono } from 'hono'
import { createApi } from './api.ts'
import { Engine } from './engine.ts'
import { currentBranch, githubSlug } from './git.ts'
import { listIssues } from './github.ts'
import { hcDriver } from './hc.ts'
import { Store } from './store.ts'
import { attachTerminalSockets } from './terminal-ws.ts'

const ROOT = fileURLToPath(new URL('../../..', import.meta.url))
const HOME = process.env.FACTORY_HOME ?? join(homedir(), '.local', 'share', 'agent-factory')
const SKILLS_DIR = process.env.FACTORY_SKILLS_DIR ?? join(homedir(), '.agents', 'skills')
const PORT = Number(process.env.PORT ?? 4317)
/** 127.0.0.1 by default; 0.0.0.0 exposes the API, which launches agents, to the whole network. */
const HOST = process.env.HOST ?? '127.0.0.1'
const INTAKE_MS = Number(process.env.FACTORY_INTAKE_MS ?? 60_000)

const store = new Store(HOME)
const engine = new Engine({ store, driver: hcDriver, skillsDir: SKILLS_DIR })

// First start: register this repository as a project so there is something to try.
if (store.state.projects.length === 0 && existsSync(join(ROOT, '.git'))) {
  store.state.projects.push({
    id: 'workshop',
    name: 'workshop',
    repoPath: ROOT.replace(/\/$/, ''),
    baseBranch: await currentBranch(ROOT),
    github: await githubSlug(ROOT),
    tracker: 'local',
    autoPR: false,
    intake: { enabled: false, label: 'factory' },
  })
  store.save()
}

engine.recover()

const app = new Hono()
app.route('/api', createApi(store, engine, hcDriver, SKILLS_DIR))
const dist = process.env.FACTORY_WEB_DIST ?? join(ROOT, 'apps', 'web', 'dist')
if (existsSync(dist)) {
  app.use('/*', serveStatic({ root: dist }))
  app.get('*', serveStatic({ path: join(dist, 'index.html') }))
}

/** Dispatch new labelled issues, project by project; one project's failure never affects another. */
async function intake(): Promise<void> {
  for (const p of store.state.projects) {
    if (!p.intake.enabled || !p.github) continue
    try {
      for (const issue of await listIssues(p.github, p.intake.label)) {
        if (store.state.runs.some((r) => r.projectId === p.id && r.input.issue?.number === issue.number))
          continue
        engine.createRun({
          project: p,
          input: { title: issue.title, request: issue.body, issue },
        })
      }
    } catch (err) {
      console.error(`[intake] ${p.name}:`, err instanceof Error ? err.message : err)
    }
  }
}
setInterval(intake, INTAKE_MS).unref()

const server = serve({ fetch: app.fetch, port: PORT, hostname: HOST }, (info) => {
  console.log(`Software factory listening on http://${HOST}:${info.port} (data: ${HOME})`)
})

attachTerminalSockets(server as unknown as import('node:http').Server, store, hcDriver)

for (const sig of ['SIGINT', 'SIGTERM'] as const) {
  process.on(sig, () => {
    store.flush()
    process.exit(0)
  })
}
