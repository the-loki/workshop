# Agent Factory · 软件工厂

An automated software factory on your own machine. Pick which local coding agent — **Claude Code**, **Codex**, **pi** or **Antigravity (agy)** — plays each role, and every request or GitHub issue walks the same fixed pipeline built on the **Wayfinder** process. Agents run in herdr-core terminals, so you can watch or take over any of them at any time, but the pipeline never waits for you.

本机的自动化软件工厂：在网页上为每个角色挑选 Agent（Claude Code、Codex、pi、Antigravity），需求或 GitHub Issue 按基于 **Wayfinder** 流程的固定流水线走完。Agent 跑在 herdr-core 终端里，随时可以旁观或接管，但流水线不需要你介入。

## Pipeline

| #   | Stage          | Role               | Skill                 | Verdicts                                         |
| --- | -------------- | ------------------ | --------------------- | ------------------------------------------------ |
| 1   | Wayfind 领航   | Designer 设计者    | `wayfinder`           | `CLEAR` / `OPEN` (loops, one ticket per session) |
| 2   | Spec 规格      | Designer 设计者    | `to-spec`             | `DONE` / `BLOCKED`                               |
| 3   | Tickets 拆票   | Planner 规划者     | `to-tickets`          | `DONE` / `BLOCKED`                               |
| 4   | Implement 实现 | Implementer 实现者 | `implement` (+ `tdd`) | `DONE` / `BLOCKED`                               |
| 5   | Test 测试      | Tester 测试者      | `tdd`                 | `PASS` / `FAIL` → rework                         |
| 6   | Review 审查    | Reviewer 审查者    | `code-review`         | `PASS` / `CHANGES_REQUESTED` → rework            |
| 7   | Deliver 交付   | pipeline           | —                     | push + PR when the project enables it            |

Every instruction an agent receives carries the Wayfinder directive ("Follow the Wayfinder process; do not involve me."), the agent's identity (its role and duties) and what the stage must achieve. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Requirements

- Node.js ≥ 24 (runs the TypeScript server directly), pnpm 10
- herdr-core (`hc`) with its core running
- The agents you want to use: `claude`, `codex`, `pi`, `agy`
- The Wayfinder skill family in `~/.agents/skills` (`wayfinder`, `to-spec`, `to-tickets`, `implement`, `tdd`, `code-review`, …)
- `gh` logged in, for GitHub issues and PRs

## Run

```bash
pnpm install
pnpm build          # build the web app once; the server serves it
pnpm start          # http://127.0.0.1:4317
```

Development (server with watch + Vite dev server on :5317 proxying `/api`):

```bash
pnpm dev
```

Checks:

```bash
pnpm check          # Biome (format + lint)
pnpm typecheck
pnpm test           # engine tests: full pipeline with the mock agent, rework, reminders, project isolation
```

## Layout

```
apps/server      Hono API + pipeline engine + herdr-core driver (Node, TypeScript, no build step)
apps/web         React 19 + Tailwind CSS v4 + Vite; English by default, Chinese switch
packages/shared  Domain types, stage/role labels and log-message catalog (en, zh)
```

## Environment

| Variable             | Default                        |                                                                                |
| -------------------- | ------------------------------ | ------------------------------------------------------------------------------ |
| `HOST`               | `127.0.0.1`                    | listen address; `0.0.0.0` exposes the API (which starts agents) to the network |
| `PORT`               | `4317`                         | server port                                                                    |
| `FACTORY_HOME`       | `~/.local/share/agent-factory` | state, runs, worktrees (one folder per project)                                |
| `FACTORY_SKILLS_DIR` | `~/.agents/skills`             | where agents find the skills                                                   |
| `FACTORY_INTAKE_MS`  | `60000`                        | how often labelled issues are pulled                                           |
| `FACTORY_WEB_DIST`   | `apps/web/dist`                | static web app the server serves                                               |
| `HC_BIN`             | `hc`                           | herdr-core CLI                                                                 |
| `FACTORY_API`        | `http://127.0.0.1:4317`        | (web dev) where Vite proxies `/api`                                            |

## License

MIT — see [LICENSE](./LICENSE).
