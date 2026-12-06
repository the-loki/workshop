import type { Locale, Msg, RoleId, StageId } from '@factory/shared'
import { formatMsg, ROLE_LABELS, STAGE_LABELS } from '@factory/shared'
import { createContext, type ReactNode, useContext, useMemo, useState } from 'react'

const en = {
  appName: 'Agent Factory',
  tagline: 'Wayfinder pipeline',
  projects: 'Projects',
  addProject: 'Add project',
  globalSettings: 'Defaults',
  language: 'Language',
  tabRuns: 'Runs',
  tabIssues: 'Issues',
  tabProject: 'Project',
  newRun: 'New run',
  noProjects: 'No project yet. Add a local git repository to start.',
  noRuns: 'No runs yet. Start one from a request or a GitHub issue.',
  selectRun: 'Select a run to see its stages, terminals and log.',
  status_queued: 'Queued',
  status_running: 'Running',
  status_needs_human: 'Needs human',
  status_succeeded: 'Succeeded',
  status_failed: 'Failed',
  status_cancelled: 'Cancelled',
  active: 'active',
  cancel: 'Cancel',
  retry: 'Retry',
  delete: 'Delete',
  confirmDelete: 'Delete this run, its worktree, branch and files?',
  sessions: 'Sessions',
  screen: 'Terminal',
  brief: 'Brief',
  result: 'Result',
  log: 'Log',
  live: 'live',
  transcript: 'transcript',
  attachHint: 'Take over in a terminal:',
  copy: 'Copy',
  copied: 'Copied',
  sendPlaceholder: 'Type to the agent (sent as a message)…',
  send: 'Send',
  pressEnter: 'Enter',
  pressEsc: 'Esc',
  rework: 'rework',
  loopRework: 'test FAIL / review CHANGES_REQUESTED → back to Implement',
  loopReworkHint:
    'A failed test or a rejected review sends the work back to the Implementer with the feedback; then it is tested and reviewed again.',
  loopWayfinderHint: 'While the map has open tickets, another Wayfinder session resolves the next one.',
  branch: 'Branch',
  worktree: 'Worktree',
  pullRequest: 'Pull request',
  roles: 'Roles',
  title: 'Title',
  titleOptional: 'Title (optional)',
  request: 'Request',
  requestPlaceholder: 'Describe what you want built. The Designer will chart it the Wayfinder way.',
  startStage: 'Start at',
  startAuto: 'Auto',
  inherit: 'inherit',
  create: 'Create',
  save: 'Save',
  saved: 'Saved',
  close: 'Close',
  issuesNoRepo: 'This project has no GitHub repository. Set one under Project.',
  labelFilter: 'Label filter',
  refresh: 'Refresh',
  dispatch: 'Dispatch',
  dispatched: 'Dispatched',
  openRun: 'Open run',
  noIssues: 'No open issues.',
  loading: 'Loading…',
  name: 'Name',
  repoPath: 'Repository path',
  repoPathHint: 'Absolute path of a local git repository',
  baseBranch: 'Base branch',
  github: 'GitHub repository',
  githubHint: 'owner/repo — detected from origin when empty',
  tracker: 'Issue tracker',
  trackerLocal: 'Local markdown (no writes to GitHub)',
  trackerGithub: 'GitHub Issues (agents create maps and tickets on GitHub)',
  autoPR: 'Push the branch and open a PR on delivery',
  intake: 'Auto-dispatch issues with label',
  concurrency: 'Concurrent runs',
  concurrencyHint: 'This project’s own slots; projects never share them',
  roleOverrides: 'Role → agent (this project)',
  removeProject: 'Remove project',
  confirmRemoveProject: 'Unregister this project? Its repository is not touched.',
  defaultRoles: 'Default role → agent',
  agentLanguage: 'Language of agent instructions',
  maxWayfinder: 'Max Wayfinder sessions per run',
  maxReworks: 'Max rework loops',
  stageTimeout: 'Stage timeout (minutes)',
  autoTrust: 'Auto-accept the folder-trust prompt in new worktrees',
  agents: 'Agents on this machine',
  notInstalled: 'not installed',
  pipeline: 'Pipeline',
  role_none: 'pipeline',
  verdict: 'verdict',
  error: 'Error',
  fromIssue: 'From issue',
  noRunsTitle: 'Nothing on the line',
  noProjectsTitle: 'No projects yet',
  selectRunTitle: 'Pick a run',
  noResultYet: 'No result yet',
  connecting: 'connecting…',
  reconnecting: 'reconnecting…',
  modeFit: 'Fit',
  modeWatch: 'Watch',
  termModeHint:
    'Fit: the agent’s terminal takes this panel’s size and you can type into it. Watch: read-only at its own size.',
  termFitHint: 'interactive · typing goes to the agent',
  termWatchHint: 'watching · read-only',
  theme: 'Theme',
  runsCount: (n: number) => `${n} run${n === 1 ? '' : 's'}`,
  activeCount: (n: number) => `${n} active`,
  minutesAgo: (n: number) =>
    n < 1
      ? 'just now'
      : n < 60
        ? `${n}m ago`
        : n < 1440
          ? `${Math.floor(n / 60)}h ago`
          : `${Math.floor(n / 1440)}d ago`,
}

type Dict = typeof en

const zh: Dict = {
  appName: '软件工厂',
  tagline: 'Wayfinder 流水线',
  projects: '项目',
  addProject: '添加项目',
  globalSettings: '默认设置',
  language: '语言',
  tabRuns: '运行',
  tabIssues: 'Issue',
  tabProject: '项目设置',
  newRun: '新建运行',
  noProjects: '还没有项目。添加一个本地 git 仓库开始。',
  noRuns: '还没有运行。从一段需求或一个 GitHub Issue 开始。',
  selectRun: '选择一个运行，查看阶段、终端和日志。',
  status_queued: '排队中',
  status_running: '运行中',
  status_needs_human: '需要人工',
  status_succeeded: '已完成',
  status_failed: '失败',
  status_cancelled: '已取消',
  active: '进行中',
  cancel: '取消',
  retry: '重试',
  delete: '删除',
  confirmDelete: '删除这次运行及其工作树、分支和文件？',
  sessions: '会话',
  screen: '终端',
  brief: '简报',
  result: '结果',
  log: '日志',
  live: '实时',
  transcript: '记录',
  attachHint: '在终端里接管：',
  copy: '复制',
  copied: '已复制',
  sendPlaceholder: '对 Agent 说话（作为一条消息发送）…',
  send: '发送',
  pressEnter: '回车',
  pressEsc: 'Esc',
  rework: '返工',
  loopRework: '测试不过 / 审查打回 → 回到实现',
  loopReworkHint: '测试失败或审查打回时，带着意见交回实现者重改，改完重新测试、重新审查。',
  loopWayfinderHint: '地图上还有未决的票时，再开一次 Wayfinder 会话解决下一张。',
  branch: '分支',
  worktree: '工作树',
  pullRequest: 'PR',
  roles: '角色',
  title: '标题',
  titleOptional: '标题（可选）',
  request: '需求',
  requestPlaceholder: '描述你想做什么。设计者会按 Wayfinder 的方式把它理清。',
  startStage: '起始阶段',
  startAuto: '自动',
  inherit: '继承',
  create: '创建',
  save: '保存',
  saved: '已保存',
  close: '关闭',
  issuesNoRepo: '这个项目没有配置 GitHub 仓库，请在「项目设置」里填写。',
  labelFilter: '按标签筛选',
  refresh: '刷新',
  dispatch: '派发',
  dispatched: '已派发',
  openRun: '打开运行',
  noIssues: '没有打开的 Issue。',
  loading: '加载中…',
  name: '名称',
  repoPath: '仓库路径',
  repoPathHint: '本地 git 仓库的绝对路径',
  baseBranch: '基础分支',
  github: 'GitHub 仓库',
  githubHint: 'owner/repo，留空时从 origin 推断',
  tracker: 'Issue tracker',
  trackerLocal: '本地 markdown（不写 GitHub）',
  trackerGithub: 'GitHub Issues（Agent 会在 GitHub 上建地图和票）',
  autoPR: '交付时推送分支并开 PR',
  intake: '自动派发带此标签的 Issue',
  concurrency: '并发运行数',
  concurrencyHint: '本项目独占的名额，项目之间互不占用',
  roleOverrides: '角色 → Agent（本项目）',
  removeProject: '移除项目',
  confirmRemoveProject: '移除这个项目？不会改动它的仓库。',
  defaultRoles: '默认角色 → Agent',
  agentLanguage: '发给 Agent 的指令语言',
  maxWayfinder: '每次运行最多 Wayfinder 会话数',
  maxReworks: '最多返工次数',
  stageTimeout: '阶段超时（分钟）',
  autoTrust: '在新工作树里自动确认「信任此文件夹」提示',
  agents: '本机的 Agent',
  notInstalled: '未安装',
  pipeline: '流水线',
  role_none: '流水线',
  verdict: '结论',
  error: '错误',
  fromIssue: '来自 Issue',
  noRunsTitle: '流水线还空着',
  noProjectsTitle: '还没有项目',
  selectRunTitle: '选择一个运行',
  noResultYet: '还没有结果',
  connecting: '连接中…',
  reconnecting: '重新连接中…',
  modeFit: '适配',
  modeWatch: '旁观',
  termModeHint:
    '适配：Agent 的终端按这个面板的大小重排，可以直接键入。旁观：只读，保持终端原尺寸并缩放显示。',
  termFitHint: '交互中 · 键入会发给 Agent',
  termWatchHint: '旁观中 · 只读',
  theme: '主题',
  runsCount: (n: number) => `${n} 次运行`,
  activeCount: (n: number) => `${n} 个进行中`,
  minutesAgo: (n: number) =>
    n < 1
      ? '刚刚'
      : n < 60
        ? `${n} 分钟前`
        : n < 1440
          ? `${Math.floor(n / 60)} 小时前`
          : `${Math.floor(n / 1440)} 天前`,
}

const DICTS: Record<Locale, Dict> = { en, zh }
const STORAGE_KEY = 'factory.locale'

interface I18n {
  locale: Locale
  setLocale(l: Locale): void
  t: Dict
  stage(id: StageId): string
  role(id: RoleId): string
  fmt(m: Msg): string
}

const Ctx = createContext<I18n | null>(null)

function initialLocale(): Locale {
  const saved = localStorage.getItem(STORAGE_KEY)
  return saved === 'zh' || saved === 'en' ? saved : 'en'
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>(initialLocale)
  const value = useMemo<I18n>(
    () => ({
      locale,
      setLocale(l) {
        localStorage.setItem(STORAGE_KEY, l)
        document.documentElement.lang = l === 'zh' ? 'zh-CN' : 'en'
        setLocaleState(l)
      },
      t: DICTS[locale],
      stage: (id) => STAGE_LABELS[locale][id],
      role: (id) => ROLE_LABELS[locale][id],
      fmt: (m) => formatMsg(locale, m),
    }),
    [locale],
  )
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export function useI18n(): I18n {
  const v = useContext(Ctx)
  if (!v) throw new Error('useI18n outside I18nProvider')
  return v
}
