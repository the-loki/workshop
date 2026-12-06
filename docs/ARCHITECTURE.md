# 软件工厂：设计说明

## 目标

把本机已有的 Coding Agent（Claude Code、Codex、pi、Antigravity）编成一条固定的流水线：在网页上为每个**角色**选一个 Agent，需求或 GitHub Issue 进来后，按 **Wayfinder** 流程自动走完「理清决策 → 规格 → 拆票 → 实现 → 测试 → 审查 → 交付」，全程不需要人介入；但任何时候人都可以旁观或接管。支持多个项目同时运行，项目之间互不干扰。

## 总体结构

```
┌──────────── apps/web（React + Tailwind v4，en/zh）────────────┐
│ 项目侧栏 · 运行看板 · 运行详情（实时终端/简报/结果/日志）      │
│ Issue 列表与派发 · 项目设置 · 全局默认                          │
└───────────────▲──────────────── HTTP + SSE ───────────────────┘
                │
┌───────────────┴──── apps/server（Hono，Node 直接跑 TS）─────────┐
│ API ─ Engine（按项目排队、阶段推进、返工、会话看护）            │
│        │            │                 │                         │
│   prompts.ts     git worktree      Issue 拉取 / 开 PR（gh）     │
│ （简报，en/zh）   （每次运行一份）                               │
│        │                                                        │
│   TerminalDriver ── hc（herdr-core）── claude / codex / pi / agy │
└─────────────────────────────────────────────────────────────────┘
packages/shared：领域类型、阶段/角色名称、日志消息目录（en/zh）
```

三个包各自独立：前端只通过 HTTP API 和服务端通信（开发时由 Vite 代理 `/api`），服务端不依赖前端，构建好的前端存在时才顺带提供静态文件。

## 流水线与 Wayfinder

| 阶段           | 角色   | 技能                | 结论                     | 推进规则                                                                                                                                |
| -------------- | ------ | ------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| 领航 wayfinder | 设计者 | `wayfinder`         | CLEAR / OPEN             | 第 1 次会话按 Chart the map 建地图；之后每次会话按 Work through the map 解决一张票；OPEN 就再开一次会话，最多 `maxWayfinderSessions` 次 |
| 规格 spec      | 设计者 | `to-spec`           | DONE / BLOCKED           | BLOCKED 则运行失败                                                                                                                      |
| 拆票 tickets   | 规划者 | `to-tickets`        | DONE / BLOCKED           | 同上                                                                                                                                    |
| 实现 implement | 实现者 | `implement` + `tdd` | DONE / BLOCKED           | 同上                                                                                                                                    |
| 测试 test      | 测试者 | `tdd`               | PASS / FAIL              | FAIL → 回到实现（带上失败报告的指针），最多 `maxReworks` 次                                                                             |
| 审查 review    | 审查者 | `code-review`       | PASS / CHANGES_REQUESTED | 同上                                                                                                                                    |
| 交付 deliver   | 流水线 | —                   | —                        | 有新提交且项目开了自动 PR：push 并 `gh pr create`（Issue 来的运行带 `Closes #n`）                                                       |

这与 Wayfinder 技能的要求一一对应：

- **先规划，再执行**：Wayfinder 只产出决策，目的地固定为「一份能直接交给实现的规格」；路线清楚之后才交给 `to-spec`。
- **一次会话只解决一张票**：引擎为每张票开一个新的 Agent 会话（新的上下文窗口），而不是让一个会话一路做到底。
- **迷雾与 Out of scope**：交给 Agent 按技能维护在地图里；最后一次 Wayfinder 会话会被告知收敛，未决问题交给规格阶段。
- **以地图为唯一事实来源、按名称引用**：写在每份简报的「技能」一节。
- **HITL 票**：工厂是无人值守的，简报要求 Agent 自行决定，并把决定写成「AFK 假设」。

从 Issue 派发时，带 `ready-for-agent` 标签的 Issue 默认从「实现」开始（triage 已经写过 Agent Brief），其余从「领航」开始；派发时也可以手动指定起始阶段。

## 每条指令都带什么

按要求，Agent 收到的**第一条消息**和**简报**都包含三样东西：

1. Wayfinder 总纲：「按 Wayfinder 流程进行，不要让我介入。」（英文版：_Follow the Wayfinder process; do not involve me._）
2. 身份：所在角色和职责边界，例如测试者「不改业务代码」、审查者「只报告不改代码」。
3. 本阶段要做的事：一句话目标，加上简报里的分步要求。

第一条消息的格式是：`<点名技能> <总纲><身份与本阶段目标> 完整简报在 <brief.md>…结果写到 <result.md>`。各 Agent 点名技能的写法不同：claude 用 `/wayfinder`，pi 用 `/skill:wayfinder`，codex 用 `$wayfinder`，agy 用文字点名；简报里还写明了技能文件的路径，没自动加载时 Agent 自己去读。

指令语言是一项全局设置（`agentLanguage`，默认英文，可选中文），与界面语言互不影响。

## 阶段之间怎么交接

每次会话有自己的目录 `runs/<run>/sessions/<NN>-<stage>/`：

- `brief.md`：流水线写的简报（身份、目标、技能、tracker、无人值守规则、上游产物指针、交付约定）
- `result.md`：Agent 写的结果，**第一行必须是 `STATUS: <结论>`**，其后是总结和产物指针
- `transcript.txt`：会话结束时保存的终端记录

阶段之间只传**上下文指针**（文件路径、Issue 链接），不复制正文。运行目录里还有 `input.md`（原始需求或 Issue 全文与评论）、`tracker/`（本地 tracker 时的地图、决策票、规格、实现票）、`spec.md`、`tickets.md`。

Issue tracker 有两种模式，每个项目单独选：

- **local**（默认）：地图和票是运行目录里的 markdown 文件，不在 GitHub 上写任何东西。
- **github**：Agent 用 `gh` 在仓库里建地图和票（仓库里有 `docs/agents/issue-tracker.md` 时以它为准）。

## Agent 怎么运行：herdr-core

每次会话都是一个 `hc run --bg --no-parent` 启动的**交互式** Agent，第一条消息随启动参数送达（hc 的规则：不要往启动中的 Agent 里 send）。好处：

- 人可以随时 `hc attach <终端>` 接管，网页上也能看实时屏幕、发消息、按回车或 Esc。
- 服务重启不会杀掉 Agent（终端归 hc 管）。

看护循环每 2.5 秒用 `hc get` 读一次状态（Agent 通过 OSC 7501 上报 `idle/working/done/blocked/error`），判定规则：

| 情况                                              | 处理                                                                                                                                       |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `result.md` 存在、结论合法，且 Agent 不在 working | 会话成功；保存记录，关闭终端                                                                                                               |
| 还没开始干活，屏幕上是目录信任提示                | 按该 Agent 的按键自动确认（claude：下、回车；codex、agy：回车），可在设置里关闭。不依赖 `blocked`：实测 codex 显示信任提示时不上报任何状态 |
| 其他 `blocked`（权限、提问）                      | 运行标为「需要人工」，计时暂停；Agent 恢复工作后自动继续                                                                                   |
| 回合结束（idle/done）但没有结果文件               | 发提醒消息（也带总纲），最多 2 次，之后判失败                                                                                              |
| 进程退出且没有结果                                | 失败，终端保留供查看                                                                                                                       |
| 超过 `stageTimeoutMin`                            | 中断并判失败                                                                                                                               |

之所以靠**结果文件**判定，而不只看状态：实测 agy 结束回合后报告的是 `idle` 而不是 `done`，刚确认完信任提示的 Agent 也会短暂报告 `idle`。所以状态只用来判断「是否还在干活」，成败一律以结果文件为准。

## 网页里的终端

运行详情里的终端是真终端（xterm.js），不是文本快照：

- 服务端为每个查看者在伪终端里跑一个 `hc attach <终端>`（`apps/server/src/pty-bridge.py`，只用 Python 标准库），字节流经 WebSocket `/api/terminals/<终端>/attach` 推给浏览器。断开浏览器只是退出 attach，不会结束 Agent。
- **适配**（默认）：交互式 attach，Agent 的终端按面板大小重排（随窗口变化），可以直接在页面里键入。
- **旁观**：`--observe` 只读，保持终端原尺寸，按宽度缩放显示。
- 会话结束后显示保存的终端记录。只能打开本工厂启动过的终端。

## 看护的健壮性

`hc get` 偶尔会返回临时错误（实测 `kind: unavailable`，"registry persistence timed out"）。看护循环只把 `not_found` 当作终端消失；其他错误连续 30 次（约 75 秒）才判失败。会话失败时**不会**结束 Agent 进程，终端保留给人查看或接管；只有「取消」会结束它，「重试」会先关掉失败会话留下的终端。

## 主题

界面只使用语义色（`bg / panel / line / fg / muted / accent / ok / warn / err / info` 与每个 Agent 的颜色），五套主题只负责给它们赋值：石墨、午夜、荧光（深色），纸张、白瓷（浅色）。终端配色也从当前主题读取。

## 多项目隔离

| 方面 | 做法                                                                                           |
| ---- | ---------------------------------------------------------------------------------------------- |
| 数据 | `FACTORY_HOME/projects/<项目>/runs/<运行>/`、`.../worktrees/<运行>/`，项目之间不共用目录       |
| 代码 | 每次运行一个 git worktree、一个分支 `factory/<运行>`，建在**该项目自己的仓库**上，不动主工作区 |
| 调度 | 每个项目有自己的并发名额（`maxConcurrentRuns`，可按项目覆盖），一个项目排满不会占用别的项目    |
| 配置 | 角色 → Agent 映射可以按项目覆盖；tracker、Issue 自动拉取、自动 PR 都是项目级设置               |
| 终端 | 名称 `f-<运行>-<序号>-<阶段>`，标签 `factory.project/run/stage`，不会冲突                      |
| 故障 | Issue 拉取逐项目 try/catch；一次运行失败只影响它自己                                           |
| 界面 | 先选项目，运行看板、Issue、设置都只显示当前项目                                                |

## 国际化

- 界面默认英文，可切换中文（保存在浏览器 localStorage）。
- 服务端日志和错误不存成句子，只存**消息键 + 参数**（`{ key: 'reworkStart', params: { stage, verdict, n } }`），由前端按当前语言渲染；名为 `stage` 的参数渲染成本地化的阶段名，嵌套的消息递归渲染。消息目录在 `packages/shared/src/i18n.ts`。
- Agent 指令语言独立设置，见上文。

## 演示 Agent（mock）

`mock` 不调用任何模型，按阶段写出像样的产物：Wayfinder 第一次 OPEN、第二次 CLEAR，审查第一次打回、第二次通过，实现阶段真的提交代码。它同样跑在 hc 终端里，所以能不花 token 走通整条链路。测试和演示都用它。

## 测试

`apps/server/test/engine.test.ts` 在引擎的公开接口上测试（假的 TerminalDriver 换掉 hc，用真的临时 git 仓库）：

1. 一次运行按 Wayfinder 路线走完全部阶段，审查打回后返工一次；每份简报都有总纲、身份、本阶段目标；返工那次拿到了审查意见的指针。
2. 回合结束却没写结果时发提醒，提醒也带总纲。
3. 结论解析只认本阶段允许的取值。
4. 中英文第一条消息都带技能、总纲、身份、本阶段目标。
5. 多项目隔离：各自的目录、各自的并发名额、项目级角色映射、worktree 属于各自的仓库。

## 已知限制与后续

- 状态存在一个 JSON 文件里，单机够用；规模上去再换 SQLite。
- 服务重启时正在跑的运行标为「中断」，需要手动重试（终端里的 Agent 还在，可以 attach 看）。
- 每个新 worktree 都会让 claude/codex 在自己的配置里记一条「已信任」目录。
- github tracker 模式下，Agent 会真的在 GitHub 上建 issue，默认关闭。
- 还没做：多机（hc 支持 `--on <machine>`，可以把会话派到别的机器）、按 Issue 评论触发返工、费用统计。
