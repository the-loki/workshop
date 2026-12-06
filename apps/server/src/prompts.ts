// Every instruction an agent receives, in English and Chinese.
// Each one carries the Wayfinder directive, the agent's identity, and what this stage must achieve.
import type { Locale, Project, RoleId, Run, Session, StageId } from '@factory/shared'
import { ROLE_LABELS, STAGE_LABELS } from '@factory/shared'
import { resultPathOf, STAGES } from './pipeline.ts'

export interface BriefInput {
  run: Run
  project: Project
  stage: StageId
  session: Session
  resultPath: string
  skillsDir: string
  /** Earlier finished sessions, oldest first: context pointers to upstream artifacts. */
  prior: Session[]
  /** Wayfinder: the first session charts the map, later ones work through it. */
  wayfinderMode?: 'chart' | 'work'
  lastWayfinderSession?: boolean
  /** On rework: the result file that raised the problems. */
  feedbackPath?: string
}

interface Texts {
  directive: string
  duties: Record<RoleId, string>
  goals: Record<StageId, string>
  identity(stage: StageId): string
  task(b: BriefInput, specSource: string, hasSpec: boolean): string
  specSource(hasSpec: boolean, run: Run): string
  tracker(run: Run, project: Project): string
  prior(prior: Session[]): string
  brief(b: BriefInput, task: string): string
  first(stage: StageId, skillRef: string, briefPath: string, resultPath: string): string
  nudge(resultPath: string): string
}

const roleOf = (stage: StageId) => STAGES[stage].role

const en: Texts = {
  directive: 'Follow the Wayfinder process; do not involve me.',
  duties: {
    designer:
      'You own requirements and design: understand the request, make the decisions the Wayfinder way, and produce the spec. You do not write product code',
    planner:
      'You own planning: slice the spec into independently deliverable implementation tickets and order them. You do not write product code',
    implementer:
      'You own implementation: write code and tests to the spec and tickets, and commit them to the current branch',
    tester:
      'You own verification: independently check that the implementation meets the bar. You do not change product code; you run tests, add tests and give a verdict',
    reviewer:
      'You own review: check that the code follows the repo standards and the spec. You only report problems; you do not change code',
  },
  goals: {
    wayfinder:
      'use Wayfinder to clear the fog in the request: name the destination, chart a map of decisions, resolve one decision ticket per session, until the way to a spec is clear',
    spec: 'synthesize the request and the Wayfinder decisions into a spec that can be handed straight to implementation, including the test seams',
    tickets: 'slice the spec into tracer-bullet vertical implementation tickets with their blocking edges',
    implement: 'implement the spec and tickets in the worktree with TDD, and commit',
    test: 'verify the implementation independently: run the full test suite, typecheck and lint, check key behaviour is covered, and give PASS or FAIL',
    review: 'review the branch along the Standards and Spec axes, and give PASS or CHANGES_REQUESTED',
    deliver: 'push the branch and open a PR (done by the pipeline itself)',
  },
  identity(stage) {
    const role = roleOf(stage)
    const who = role
      ? `the ${ROLE_LABELS.en[role]} on an automated software-factory pipeline. ${this.duties[role]}.`
      : 'the pipeline.'
    return `Your identity: ${who} This stage: ${STAGE_LABELS.en[stage]} (${stage}). What it must achieve: ${this.goals[stage]}.`
  },
  specSource: (hasSpec, run) =>
    hasSpec
      ? 'The spec is in the result of the Spec stage among the upstream artifacts.'
      : `There is no upstream spec: treat the original request \`${run.dir}/input.md\` as the spec.`,
  tracker(run, project) {
    if (project.tracker === 'github' && project.github) {
      const origin = run.input.issue
        ? `\n- This run comes from issue #${run.input.issue.number} (${run.input.issue.url}). Reference it from the map and the spec you create.`
        : ''
      return `- Use GitHub Issues in \`${project.github}\` through the \`gh\` CLI.
- If the repo has \`docs/agents/issue-tracker.md\`, it takes precedence.${origin}`
    }
    return `- This run uses a **local markdown tracker** rooted at \`${run.dir}/tracker/\`. Do not create or edit any GitHub issue.
- Wayfinder map: \`tracker/map.md\` (equivalent to an issue labelled \`wayfinder:map\`; body follows the skill's template).
- Decision tickets: one file each, \`tracker/wf-<NN>-<slug>.md\`, with a header of \`Type: research|prototype|grilling|task\`, \`Status: open|closed\`, \`Assignee:\`, \`Blocked by: <file, …>\`; the answer goes under \`## Resolution\`.
- Spec: \`tracker/spec.md\`; implementation tickets: \`tracker/tickets/<NN>-<slug>.md\` with \`Labels: ready-for-agent\` and \`Blocked by:\` headers.`
  },
  prior: (prior) =>
    prior.length === 0
      ? '- (none, this is the first stage)'
      : prior
          .map(
            (s) =>
              `- ${STAGE_LABELS.en[s.stage]} (${s.stage}, session ${s.seq}, verdict ${s.verdict ?? 'none'}): \`${resultPathOf(s)}\``,
          )
          .join('\n'),
  task(b, specSource, hasSpec) {
    const { run, project } = b
    switch (b.stage) {
      case 'wayfinder':
        if (b.wayfinderMode === 'chart')
          return `Work in the **Chart the map** mode of the wayfinder skill.
1. The destination is fixed: **a spec that can be handed straight to implementation**. The next stage writes it with to-spec.
2. Fan out breadth-first across the decision space. If there is no fog (the way is clear and one session can do it), **do not create a map**: record the destination and the key decisions in the result, verdict \`CLEAR\`.
3. Otherwise create the map and the decision tickets you can state precisely now, wire blocking edges in a second pass, and sketch the rest into Not yet specified.
4. Research tickets may be resolved in parallel by subagents as the skill says (with the local tracker, write notes to \`${run.dir}/research/\` instead of a branch).
5. Do not hand-resolve tickets in this session (research excepted). Finish with verdict \`OPEN\` and the map location in the result.`
        return `Work in the **Work through the map** mode of the wayfinder skill. The map location is in the upstream artifacts.
1. Load the map's low-resolution view, take the first frontier ticket (open, unblocked, unclaimed) and claim it first.
2. Resolve it as its type says; HITL types are resolved by you alone too, marked "AFK assumption" in the resolution.
3. Record the resolution, close the ticket, append a pointer to the map's Decisions so far, and graduate any fog that is now specifiable into new tickets.
4. Resolve exactly one ticket (research excepted).
5. Verdict: no open tickets left and Not yet specified is empty → \`CLEAR\`; otherwise \`OPEN\`.${
          b.lastWayfinderSession
            ? '\n\n**This is the last Wayfinder session of this run.** Converge as far as you can; list what is still undecided in the result, and the Spec stage will treat it as open questions. Still give the verdict that is true.'
            : ''
        }`
      case 'spec':
        return `Use the to-spec skill to synthesize the request and the Wayfinder decisions into a spec. No interview; synthesize.
- Decide the test seams yourself and write them into the spec (AFK, no confirmation needed).
- Publish the spec to the tracker and also save a copy at \`${run.dir}/spec.md\`.
- If there is not enough to write a spec, verdict \`BLOCKED\` and say what is missing; otherwise \`DONE\`.`
      case 'tickets':
        return `Use the to-tickets skill to slice the spec into tracer-bullet vertical tickets, publish them to the tracker and wire their blocking edges.
- ${specSource}
- Also write a ticket list at \`${run.dir}/tickets.md\`: order, blocking edges of each ticket, acceptance points.
- Verdict \`DONE\`; \`BLOCKED\` with the reason if it cannot be sliced.`
      case 'implement':
        return `Implement all of the work in the worktree.
- ${specSource}${hasSpec ? `\n- The ticket list is at \`${run.dir}/tickets.md\`; complete all of them in blocking order.` : ''}
- Use tdd and write tests at the seams the spec agreed; run typechecks and single test files regularly, and the full suite once at the end.
- Commit in small steps to the current branch \`${run.branch}\`, referencing the ticket or issue number. Do not switch branches.${
          b.feedbackPath
            ? `\n- **This is a rework loop.** Read \`${b.feedbackPath}\` first, fix every problem it lists, then run the full suite.`
            : ''
        }
- Verdict \`DONE\`; \`BLOCKED\` with the reason if you hit something you cannot resolve alone.`
      case 'test':
        return `You are the independent tester: verify that the implementation meets the bar. **Do not change product code.**
1. Find and run the project's full test suite, typecheck and lint; record the commands and results.
2. Check that the key behaviour is covered by tests against the acceptance points. ${specSource}
3. Where tests are missing, you may add them at the seams the spec agreed and commit (tests only).
4. Verdict: everything passes and the key behaviour is covered → \`PASS\`; otherwise \`FAIL\`, listing each failure with a reproduction command for the implementer.`
      case 'review':
        return `Use the code-review skill to review \`${project.baseBranch}...HEAD\` (the fixed point is \`${project.baseBranch}\`) along the Standards and Spec axes.
- ${specSource}
- Report only; do not change code.
- Verdict: nothing that must be fixed → \`PASS\`; otherwise \`CHANGES_REQUESTED\`, listing each must-fix (file:line, why, suggested fix).`
      case 'deliver':
        return ''
    }
  },
  brief(b, task) {
    const { run, project, stage } = b
    const def = STAGES[stage]
    const role = def.role
    return `# Software factory brief: ${STAGE_LABELS.en[stage]} (${stage}, session ${b.session.seq})

**${this.directive}**

## Your identity

You are the **${role ? ROLE_LABELS.en[role] : 'pipeline'}** on an automated software-factory pipeline. ${role ? `${this.duties[role]}.` : ''} This is an **unattended (AFK)** run: no human is online to answer questions.

## This stage

${STAGE_LABELS.en[stage]} (${stage}): ${this.goals[stage]}. The steps are under "What to do in this stage" below.

## This run

- Task: ${run.title}
- Original request: \`${run.dir}/input.md\`${run.input.issue ? ` (from issue #${run.input.issue.number}: ${run.input.issue.url})` : ''}
- Project: ${project.name}
- Working directory: \`${run.worktree}\`, a git worktree on branch \`${run.branch}\` based on \`${project.baseBranch}\`
- Run folder: \`${run.dir}\`, where every stage's shared artifacts live

## Skills

- Overall process: the \`wayfinder\` skill (\`${b.skillsDir}/wayfinder/SKILL.md\`). The whole pipeline extends the Wayfinder route: the map and its resolutions are the single source of truth; refer to tickets by name (title), never by a bare number; work beyond the destination is Out of scope.
- This stage: the \`${def.skill}\` skill. If it did not load automatically, read \`${b.skillsDir}/${def.skill}/SKILL.md\` first and follow it; other skills it names are under \`${b.skillsDir}/\` too.

## Issue tracker

${this.tracker(run, project)}

## Unattended rules

- Wherever a skill says to confirm with or ask the user, decide yourself: pick the safest option, write it down as an explicit assumption, and continue.
- Do not wait for input, do not start long-running servers, do not open other agent sessions (except subagents a skill asks for).
- Do not push, open PRs or merge; the pipeline delivers.
- Point artifacts at each other with context pointers (paths, issue links) instead of copying them.

## Upstream artifacts

${this.prior(b.prior)}

## What to do in this stage

${task}

## Delivery contract (mandatory)

When you are done, write the file \`${b.resultPath}\`:

- The first line must be \`STATUS: ${def.verdicts.join('` or `STATUS: ')}\`
- Then a short summary and the paths or links of your artifacts

Stop as soon as this file is written.
`
  },
  first(stage, skillRef, briefPath, resultPath) {
    return `${skillRef} ${this.directive} ${this.identity(stage)} This is an unattended pipeline session. The full brief is at ${briefPath}: read it first and follow it exactly, then write the result to ${resultPath}.`
  },
  nudge(resultPath) {
    return `${this.directive} Reminder: the result file ${resultPath} for this stage has not been written. Write it as the brief's delivery contract says (first line STATUS: …), then stop.`
  },
}

const zh: Texts = {
  directive: '按 Wayfinder 流程进行，不要让我介入。',
  duties: {
    designer: '负责需求与设计：理解需求、按 Wayfinder 做决策、产出规格。你不写业务代码',
    planner: '负责把规格拆成可独立交付的实现票、理清先后顺序。你不写业务代码',
    implementer: '负责按规格和票写代码与测试，并提交到当前分支',
    tester: '负责独立验证实现是否达标。你不改业务代码，只跑测试、补测试、给结论',
    reviewer: '负责审查代码是否符合仓库规范与规格。你只报告问题，不改代码',
  },
  goals: {
    wayfinder:
      '用 Wayfinder 把需求里的迷雾理清：命名目的地、建决策地图、一次会话解决一张决策票，直到通往规格的路线清楚',
    spec: '把需求和 Wayfinder 的决议综合成一份能直接交给实现的规格（含测试接缝）',
    tickets: '把规格拆成 tracer-bullet 垂直切片的实现票，并标明阻塞关系',
    implement: '按规格和票在工作树里用 TDD 写出实现并提交',
    test: '独立验证实现：跑全量测试、类型检查和 lint，检查关键行为是否有测试覆盖，给出 PASS 或 FAIL',
    review: '从 Standards 与 Spec 两条轴审查分支改动，给出 PASS 或 CHANGES_REQUESTED',
    deliver: '推送分支并开 PR（由流水线自己完成）',
  },
  identity(stage) {
    const role = roleOf(stage)
    const who = role ? `软件工厂流水线上的「${ROLE_LABELS.zh[role]}」，${this.duties[role]}。` : '流水线。'
    return `你的身份：${who}本阶段：${STAGE_LABELS.zh[stage]}（${stage}），要做的事：${this.goals[stage]}。`
  },
  specSource: (hasSpec, run) =>
    hasSpec
      ? '规格见上游产物中「规格」阶段的结果。'
      : `没有上游规格：把原始需求 \`${run.dir}/input.md\` 当作规格。`,
  tracker(run, project) {
    if (project.tracker === 'github' && project.github) {
      const origin = run.input.issue
        ? `\n- 本次运行源自 Issue #${run.input.issue.number}（${run.input.issue.url}）。新建的地图与规格要引用它。`
        : ''
      return `- 使用 GitHub Issues：仓库 \`${project.github}\`，用 \`gh\` CLI 操作。
- 如果仓库里有 \`docs/agents/issue-tracker.md\`，以它为准。${origin}`
    }
    return `- 本次运行使用**本地 markdown tracker**，根目录 \`${run.dir}/tracker/\`。不要在 GitHub 上创建或修改任何 issue。
- Wayfinder 地图：\`tracker/map.md\`（等同带 \`wayfinder:map\` 标签的 issue，正文按技能里的模板）。
- 决策票：每张一个文件 \`tracker/wf-<NN>-<slug>.md\`，文件头写 \`Type: research|prototype|grilling|task\`、\`Status: open|closed\`、\`Assignee:\`、\`Blocked by: <文件名, …>\`，决议追加在 \`## Resolution\` 小节。
- 规格：\`tracker/spec.md\`；实现票：\`tracker/tickets/<NN>-<slug>.md\`，文件头写 \`Labels: ready-for-agent\` 与 \`Blocked by:\`。`
  },
  prior: (prior) =>
    prior.length === 0
      ? '- （无，这是第一个阶段）'
      : prior
          .map(
            (s) =>
              `- ${STAGE_LABELS.zh[s.stage]}（${s.stage}，第 ${s.seq} 次会话，结论 ${s.verdict ?? '无'}）：\`${resultPathOf(s)}\``,
          )
          .join('\n'),
  task(b, specSource, hasSpec) {
    const { run, project } = b
    switch (b.stage) {
      case 'wayfinder':
        if (b.wayfinderMode === 'chart')
          return `按 wayfinder 技能的 **Chart the map** 模式工作。
1. 目的地（Destination）已固定：**一份能直接交给实现的规格**。下一阶段会用 to-spec 写出它。
2. 广度优先梳理决策空间。如果没有迷雾（路线已清楚，一个会话就能做完），**不要建地图**：在结果里写下目的地和关键决策，结论 \`CLEAR\`。
3. 否则建地图，建能立刻说清楚的决策票，第二遍接好阻塞关系；迷雾写进 Not yet specified。
4. research 票可以按技能用子代理并行解决（本地 tracker 下把调研笔记写进 \`${run.dir}/research/\`，不建分支）。
5. 本会话不手工解决票（research 除外）。结束时结论 \`OPEN\`，结果里写出地图位置。`
        return `按 wayfinder 技能的 **Work through the map** 模式工作。地图位置见上游产物。
1. 先读地图的低清视图，取前沿（open、未阻塞、未认领）上的第一张票，先认领。
2. 按票的类型解决它；HITL 类型同样由你独立完成，决议里标注「AFK 假设」。
3. 记录决议、关闭票、在地图的 Decisions so far 追加一行指针；把已能说清的迷雾升级成新票。
4. 只解决一张票（research 票例外）。
5. 结论：地图上已无未关闭的票、Not yet specified 也已清空 → \`CLEAR\`；否则 \`OPEN\`。${
          b.lastWayfinderSession
            ? '\n\n**这是本次运行最后一次 Wayfinder 会话。** 尽量收敛；仍未决的问题列在结果里，规格阶段会把它们当作开放问题处理。结论仍按实际情况写。'
            : ''
        }`
      case 'spec':
        return `用 to-spec 技能，把原始需求与 Wayfinder 的决议综合成一份规格。不要访谈，直接综合。
- 测试接缝由你确定并写进规格（AFK，不需要和用户确认）。
- 规格发布到 tracker，同时在 \`${run.dir}/spec.md\` 保存一份副本。
- 信息不足、无法写出规格时，结论 \`BLOCKED\` 并写明缺什么；否则 \`DONE\`。`
      case 'tickets':
        return `用 to-tickets 技能，把规格拆成 tracer-bullet 垂直切片的票，发布到 tracker 并接好阻塞边。
- ${specSource}
- 同时在 \`${run.dir}/tickets.md\` 写一份票清单：顺序、每张票的阻塞关系、验收要点。
- 结论 \`DONE\`；无法拆票时 \`BLOCKED\` 并说明原因。`
      case 'implement':
        return `在工作目录里实现全部工作。
- ${specSource}${hasSpec ? `\n- 票清单见 \`${run.dir}/tickets.md\`，按阻塞顺序全部完成。` : ''}
- 用 tdd，在规格约定的接缝写测试；定期跑类型检查和单个测试文件，最后跑一次全量测试。
- 小步提交到当前分支 \`${run.branch}\`，提交信息引用票号或 Issue 号。不要切换分支。${
          b.feedbackPath
            ? `\n- **这是返工。** 先读 \`${b.feedbackPath}\`，逐条修复里面指出的问题，再跑全量测试。`
            : ''
        }
- 结论 \`DONE\`；遇到无法独立解决的阻碍时 \`BLOCKED\` 并写明原因。`
      case 'test':
        return `你是独立的测试者，验证实现是否达标。**不要改业务代码。**
1. 找出并运行项目的全量测试、类型检查和 lint，记录命令与结果。
2. 对照验收点检查关键行为是否有测试覆盖。${specSource}
3. 缺测试时，可以在规格约定的接缝补测试并提交（只加测试）。
4. 结论：全部通过且关键行为有覆盖 → \`PASS\`；否则 \`FAIL\`，逐条列出失败项与复现命令，供实现者返工。`
      case 'review':
        return `用 code-review 技能审查 \`${project.baseBranch}...HEAD\` 的改动（fixed point 就是 \`${project.baseBranch}\`）：Standards 与 Spec 两条轴。
- ${specSource}
- 只报告，不改代码。
- 结论：没有必须修的问题 → \`PASS\`；否则 \`CHANGES_REQUESTED\`，逐条列出必须修的问题（文件:行、原因、建议改法）。`
      case 'deliver':
        return ''
    }
  },
  brief(b, task) {
    const { run, project, stage } = b
    const def = STAGES[stage]
    const role = def.role
    return `# 软件工厂简报：${STAGE_LABELS.zh[stage]}（${stage}，第 ${b.session.seq} 次会话）

**${this.directive}**

## 你的身份

你是自动化软件工厂流水线上的「${role ? ROLE_LABELS.zh[role] : '流水线'}」。${role ? `${this.duties[role]}。` : ''}这是一次**无人值守（AFK）**运行，没有人在线回答问题。

## 本阶段

${STAGE_LABELS.zh[stage]}（${stage}）：${this.goals[stage]}。具体步骤见下文「本阶段要做的事」。

## 本次运行

- 任务：${run.title}
- 原始需求：\`${run.dir}/input.md\`${run.input.issue ? `（来自 Issue #${run.input.issue.number}：${run.input.issue.url}）` : ''}
- 项目：${project.name}
- 工作目录：\`${run.worktree}\`，git worktree，分支 \`${run.branch}\`，基于 \`${project.baseBranch}\`
- 运行目录：\`${run.dir}\`，各阶段共享的产物都在这里

## 技能

- 总纲：\`wayfinder\` 技能（\`${b.skillsDir}/wayfinder/SKILL.md\`）。整条流水线是 Wayfinder 路线的延伸：地图与决议是唯一的事实来源，引用时按名称（标题）指代，不要只写编号；越过目的地的工作归 Out of scope。
- 本阶段：\`${def.skill}\` 技能。如果它没有自动加载，先读 \`${b.skillsDir}/${def.skill}/SKILL.md\` 并照做；技能里点名的其他技能也在 \`${b.skillsDir}/\` 下。

## Issue tracker

${this.tracker(run, project)}

## 无人值守规则

- 技能要求「和用户确认」「问用户」的地方，由你代为决定：选最稳妥的方案，写成明确的假设记下来，然后继续。
- 不要等待输入，不要启动常驻服务，不要另开 Agent 会话（技能本身要求的子代理除外）。
- 不要 push、开 PR 或合并，交付由流水线完成。
- 产物之间用上下文指针互相引用（路径、issue 链接），不要整段复制。

## 上游产物

${this.prior(b.prior)}

## 本阶段要做的事

${task}

## 交付约定（必须遵守）

完成时写文件 \`${b.resultPath}\`：

- 第一行必须是 \`STATUS: ${def.verdicts.join('` 或 `STATUS: ')}\`
- 其后是简短总结，以及指向产物的路径或链接

写完这个文件就停下，不要再做别的。
`
  },
  first(stage, skillRef, briefPath, resultPath) {
    return `${skillRef} ${this.directive}${this.identity(stage)}这是无人值守的流水线会话。完整简报在 ${briefPath}，先读它并严格照做，完成后把结果写到 ${resultPath}。`
  },
  nudge(resultPath) {
    return `${this.directive}提醒：本阶段的结果文件 ${resultPath} 还没有写。请按简报的交付约定写好它（第一行 STATUS: …），然后停下。`
  },
}

const TEXTS: Record<Locale, Texts> = { en, zh }

export function directive(locale: Locale): string {
  return TEXTS[locale].directive
}

export function buildBrief(locale: Locale, b: BriefInput): string {
  const t = TEXTS[locale]
  const hasSpec = b.prior.some((s) => s.stage === 'spec' && s.status === 'ok')
  return t.brief(b, t.task(b, t.specSource(hasSpec, b.run), hasSpec))
}

export function firstMessage(
  locale: Locale,
  stage: StageId,
  skillRef: string,
  briefPath: string,
  resultPath: string,
): string {
  return TEXTS[locale].first(stage, skillRef, briefPath, resultPath)
}

export function nudgeMessage(locale: Locale, resultPath: string): string {
  return TEXTS[locale].nudge(resultPath)
}
