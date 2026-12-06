// Labels and server message templates in every supported language.
import type { Locale, Msg, MsgKey, RoleId, StageId } from './types.ts'

export const LOCALES: Locale[] = ['en', 'zh']

export const STAGE_LABELS: Record<Locale, Record<StageId, string>> = {
  en: {
    wayfinder: 'Wayfind',
    spec: 'Spec',
    tickets: 'Tickets',
    implement: 'Implement',
    test: 'Test',
    review: 'Review',
    deliver: 'Deliver',
  },
  zh: {
    wayfinder: '领航',
    spec: '规格',
    tickets: '拆票',
    implement: '实现',
    test: '测试',
    review: '审查',
    deliver: '交付',
  },
}

export const ROLE_LABELS: Record<Locale, Record<RoleId, string>> = {
  en: {
    designer: 'Designer',
    planner: 'Planner',
    implementer: 'Implementer',
    tester: 'Tester',
    reviewer: 'Reviewer',
  },
  zh: {
    designer: '设计者',
    planner: '规划者',
    implementer: '实现者',
    tester: '测试者',
    reviewer: '审查者',
  },
}

const MESSAGES: Record<Locale, Record<MsgKey, string>> = {
  en: {
    raw: '{text}',
    created: 'Created; starting at the {stage} stage',
    interrupted: 'The server restarted and interrupted this run. Retry to resume from the interrupted stage.',
    cancelled: 'Cancelled',
    requeued: 'Queued again',
    worktreeReady: 'Worktree ready: {path} (branch {branch})',
    initialCommit: 'The repository had no commits; created an empty initial commit on {branch}',
    wayfinderOpen: 'The map still has open tickets; starting another Wayfinder session',
    wayfinderExhausted: 'Out of Wayfinder sessions; moving to Spec with the open questions',
    stageFailed: '{stage} failed: {reason}',
    stageBlocked: '{stage} is blocked; see {path}',
    reworkExhausted: '{stage} still rejects after {n} rework loops',
    reworkStart: '{stage} rejected ({verdict}); rework loop {n}',
    pipelineDone: 'Pipeline finished',
    sessionStart: '{stage} handed to {agent} in terminal {terminal}',
    sessionVerdict: '{stage} verdict: {verdict}',
    sessionFailed: '{stage} failed: {reason} (terminal {terminal} kept for inspection)',
    needsHuman: 'Terminal {terminal} needs a human',
    resumed: 'Resumed',
    trustAccepted: 'Accepted the folder-trust prompt of {agent}',
    nudged: 'Turn ended without a result file; reminder {n}',
    dirtyWorktree: 'The worktree has uncommitted changes; they are not part of the delivery',
    noNewCommits: 'Branch {branch} has no new commits over {base}',
    prOpened: 'Pull request opened: {url}',
    branchReady: 'Branch {branch} has {n} new commits; see {path}',
    noVerdict: 'no verdict',
    agentExited: 'the agent exited (code {code}) without a result file',
    invalidStatus: 'the first line of the result file is not a valid STATUS',
    terminalGone: 'terminal {terminal} disappeared',
    timeout: 'not finished within {min} minutes',
    nudgeExhausted: 'still no result file after {n} reminders',
  },
  zh: {
    raw: '{text}',
    created: '已创建，从「{stage}」阶段开始',
    interrupted: '服务重启，运行被中断。点「重试」从中断的阶段继续。',
    cancelled: '已取消',
    requeued: '重新排队',
    worktreeReady: '工作树就绪：{path}（分支 {branch}）',
    initialCommit: '仓库还没有任何提交，已在 {branch} 上建了一个空的初始提交',
    wayfinderOpen: '地图仍有未决的票，开始下一次 Wayfinder 会话',
    wayfinderExhausted: 'Wayfinder 会话次数用尽，带着开放问题进入规格阶段',
    stageFailed: '「{stage}」失败：{reason}',
    stageBlocked: '「{stage}」受阻，见 {path}',
    reworkExhausted: '返工 {n} 次后「{stage}」仍未通过',
    reworkStart: '「{stage}」打回（{verdict}），第 {n} 次返工',
    pipelineDone: '流水线完成',
    sessionStart: '「{stage}」由 {agent} 担任，终端 {terminal}',
    sessionVerdict: '「{stage}」结论 {verdict}',
    sessionFailed: '「{stage}」失败：{reason}（终端 {terminal} 保留，可 attach 查看）',
    needsHuman: '终端 {terminal} 需要人工处理',
    resumed: '已恢复运行',
    trustAccepted: '已确认 {agent} 的目录信任提示',
    nudged: '回合已结束但没有结果文件，第 {n} 次提醒',
    dirtyWorktree: '工作树里还有未提交的改动，未纳入交付',
    noNewCommits: '分支 {branch} 相对 {base} 没有新提交',
    prOpened: '已开 PR：{url}',
    branchReady: '分支 {branch} 有 {n} 个新提交，可在 {path} 查看',
    noVerdict: '没有结论',
    agentExited: 'Agent 已退出（退出码 {code}），没有写结果文件',
    invalidStatus: '结果文件第一行不是合法的 STATUS',
    terminalGone: '终端 {terminal} 不见了',
    timeout: '超过 {min} 分钟未完成',
    nudgeExhausted: '提醒 {n} 次后仍没有写结果文件',
  },
}

export function msg(key: MsgKey, params?: Msg['params']): Msg {
  return params ? { key, params } : { key }
}

export function formatMsg(locale: Locale, m: Msg): string {
  return MESSAGES[locale][m.key].replace(/\{(\w+)\}/g, (_, name: string) => {
    const v = m.params?.[name]
    if (v === undefined) return `{${name}}`
    if (typeof v === 'object') return formatMsg(locale, v)
    if (name === 'stage') return STAGE_LABELS[locale][v as StageId] ?? String(v)
    return String(v)
  })
}
