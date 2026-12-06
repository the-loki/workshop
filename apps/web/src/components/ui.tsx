import type { AgentId, RunStatus } from '@factory/shared'
import type {
  ButtonHTMLAttributes,
  CSSProperties,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from 'react'
import { useEffect } from 'react'
import { useI18n } from '../i18n.tsx'

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

type Tone = 'primary' | 'ghost' | 'quiet' | 'danger'

export function Button({
  tone = 'ghost',
  size = 'md',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone; size?: 'sm' | 'md' }) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition-all',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40',
        size === 'md' ? 'h-9 px-3.5 text-[13px]' : 'h-7 px-2.5 text-[12px]',
        tone === 'primary' &&
          'bg-accent text-accent-fg shadow-[var(--glow)] hover:brightness-110 active:brightness-95',
        tone === 'ghost' && 'border border-line-strong bg-panel text-fg hover:border-subtle hover:bg-panel-2',
        tone === 'quiet' && 'text-muted hover:bg-panel-2 hover:text-fg',
        tone === 'danger' && 'border border-err/40 text-err hover:bg-err/10',
        className,
      )}
    />
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is passed in as children
    <label className="block space-y-1.5">
      <span className="block text-[12px] font-medium text-muted">{label}</span>
      {children}
      {hint && <span className="block text-[11.5px] text-subtle">{hint}</span>}
    </label>
  )
}

const control =
  'w-full rounded-lg border border-line-strong bg-panel px-3 text-[13px] text-fg placeholder:text-subtle transition-colors focus:border-accent focus:outline-none focus:ring-3 focus:ring-accent/15 disabled:opacity-60'

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(control, 'h-9', props.className)} />
}

export function TextArea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cx(control, 'min-h-32 py-2.5 leading-relaxed', props.className)} />
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cx(control, 'h-9 pr-8', props.className)} />
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange(v: boolean): void
  label: string
}) {
  return (
    <label className="flex cursor-pointer items-center gap-3 text-[13px] text-fg">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx(
          'relative h-5 w-9 shrink-0 rounded-full transition-colors',
          checked ? 'bg-accent' : 'bg-line-strong',
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 h-4 w-4 rounded-full bg-panel shadow transition-transform',
            checked ? 'translate-x-4.5' : 'translate-x-0.5',
          )}
        />
      </button>
      {label}
    </label>
  )
}

/** Status → token: one place decides how each state looks. */
export const STATUS_TONE: Record<string, string> = {
  queued: 'text-muted',
  pending: 'text-subtle',
  running: 'text-info',
  needs_human: 'text-warn',
  succeeded: 'text-ok',
  passed: 'text-ok',
  ok: 'text-ok',
  failed: 'text-err',
  cancelled: 'text-subtle',
  skipped: 'text-subtle',
}

export function StatusBadge({ status }: { status: RunStatus }) {
  const { t } = useI18n()
  const live = status === 'running' || status === 'needs_human'
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full border border-current/25 bg-current/8 px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
        STATUS_TONE[status],
      )}
    >
      <span className={cx('h-1.5 w-1.5 rounded-full bg-current', live && 'live-dot')} />
      {t[`status_${status}`]}
    </span>
  )
}

export function agentStyle(agent: AgentId): CSSProperties {
  return { '--a': `var(--agent-${agent})` } as CSSProperties
}

export function AgentChip({ agent, label }: { agent: AgentId; label?: string }) {
  return (
    <span
      style={agentStyle(agent)}
      className="inline-flex items-center gap-1 rounded-md border border-[color-mix(in_oklab,var(--a)_35%,transparent)] bg-[color-mix(in_oklab,var(--a)_12%,transparent)] px-1.5 py-px font-mono text-[11px] leading-4 text-[var(--a)]"
    >
      <span className="h-1.5 w-1.5 rounded-full bg-[var(--a)]" />
      {label ?? agent}
    </span>
  )
}

export function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string
  onClose(): void
  children: ReactNode
  wide?: boolean
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-6 pt-[8vh]">
      <button
        type="button"
        aria-label="close"
        className="fixed inset-0 cursor-default bg-[color-mix(in_oklab,var(--bg)_70%,transparent)] backdrop-blur-sm"
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        className={cx(
          'relative w-full rounded-2xl border border-line-strong bg-panel shadow-2xl shadow-black/30',
          wide ? 'max-w-2xl' : 'max-w-lg',
        )}
      >
        <div className="flex items-center justify-between px-6 pt-5 pb-1">
          <h2 className="font-display text-[26px] leading-tight text-fg">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="grid h-8 w-8 place-items-center rounded-lg text-subtle hover:bg-panel-2 hover:text-fg"
            aria-label="close"
          >
            ✕
          </button>
        </div>
        <div className="px-6 pt-3 pb-6">{children}</div>
      </div>
    </div>
  )
}

export function ErrorNote({ error }: { error?: string }) {
  if (!error) return null
  return <p className="rounded-lg border border-err/30 bg-err/8 px-3 py-2 text-[12.5px] text-err">{error}</p>
}

export function Empty({ title, children }: { title?: string; children?: ReactNode }) {
  return (
    <div className="flex h-full min-h-48 flex-col items-center justify-center gap-2 p-10 text-center">
      {title && <p className="font-display text-[22px] text-muted">{title}</p>}
      {children && <div className="max-w-sm text-[13px] text-subtle">{children}</div>}
    </div>
  )
}

export function SectionLabel({ children }: { children: ReactNode }) {
  return (
    <h3 className="font-mono text-[10.5px] font-medium tracking-[0.14em] text-subtle uppercase">
      {children}
    </h3>
  )
}
