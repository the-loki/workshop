import type { AgentId, RunStatus, StageStatus } from '@factory/shared'
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from 'react'
import { useEffect } from 'react'
import { useI18n } from '../i18n.tsx'

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

type Tone = 'primary' | 'ghost' | 'danger'

export function Button({
  tone = 'ghost',
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone }) {
  return (
    <button
      type="button"
      {...props}
      className={cx(
        'inline-flex h-8 shrink-0 items-center gap-1.5 rounded-md px-3 text-[13px] font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-40',
        'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal',
        tone === 'primary' && 'bg-signal text-ink-950 hover:bg-amber-300',
        tone === 'ghost' &&
          'border border-ink-700 bg-ink-850 text-ink-200 hover:border-ink-600 hover:bg-ink-800',
        tone === 'danger' && 'border border-rose-900/70 bg-rose-950/40 text-rose-300 hover:bg-rose-900/40',
        className,
      )}
    />
  )
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: the control is passed in as children
    <label className="block space-y-1.5">
      <span className="block text-[12px] font-medium text-ink-300">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-ink-500">{hint}</span>}
    </label>
  )
}

const control =
  'w-full rounded-md border border-ink-700 bg-ink-900 px-2.5 text-[13px] text-ink-100 placeholder:text-ink-500 focus:border-signal/70 focus:outline-none'

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={cx(control, 'h-8', props.className)} />
}

export function TextArea(props: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={cx(control, 'min-h-28 py-2 leading-relaxed', props.className)} />
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={cx(control, 'h-8 pr-7', props.className)} />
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
    <label className="flex cursor-pointer items-center gap-2.5 text-[13px] text-ink-200">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={cx(
          'relative h-5 w-9 shrink-0 rounded-full transition-colors',
          checked ? 'bg-signal' : 'bg-ink-700',
        )}
      >
        <span
          className={cx(
            'absolute top-0.5 h-4 w-4 rounded-full bg-ink-950 transition-transform',
            checked ? 'translate-x-4.5' : 'translate-x-0.5',
          )}
        />
      </button>
      {label}
    </label>
  )
}

export const STATUS_STYLE: Record<RunStatus | StageStatus, string> = {
  queued: 'text-ink-300 bg-ink-800 border-ink-700',
  pending: 'text-ink-400 bg-ink-850 border-ink-700',
  running: 'text-sky-300 bg-sky-950/50 border-sky-800/70',
  needs_human: 'text-amber-300 bg-amber-950/50 border-amber-800/70',
  succeeded: 'text-emerald-300 bg-emerald-950/50 border-emerald-800/70',
  passed: 'text-emerald-300 bg-emerald-950/50 border-emerald-800/70',
  failed: 'text-rose-300 bg-rose-950/50 border-rose-800/70',
  cancelled: 'text-ink-400 bg-ink-850 border-ink-700',
  skipped: 'text-ink-600 bg-transparent border-ink-800 border-dashed',
}

export function StatusPill({ status }: { status: RunStatus }) {
  const { t } = useI18n()
  const live = status === 'running' || status === 'needs_human'
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap',
        STATUS_STYLE[status],
      )}
    >
      {live && <span className="live-dot h-1.5 w-1.5 rounded-full bg-current" />}
      {t[`status_${status}`]}
    </span>
  )
}

const AGENT_STYLE: Record<AgentId, string> = {
  claude: 'text-orange-300 border-orange-900/70 bg-orange-950/40',
  codex: 'text-teal-300 border-teal-900/70 bg-teal-950/40',
  pi: 'text-violet-300 border-violet-900/70 bg-violet-950/40',
  agy: 'text-sky-300 border-sky-900/70 bg-sky-950/40',
  mock: 'text-ink-300 border-ink-700 bg-ink-850',
}

export function AgentChip({ agent, label }: { agent: AgentId; label?: string }) {
  return (
    <span
      className={cx(
        'inline-flex items-center rounded border px-1.5 py-px font-mono text-[11px] leading-4',
        AGENT_STYLE[agent],
      )}
    >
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
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/60 p-6 pt-[8vh] backdrop-blur-sm">
      <button type="button" aria-label="close" className="fixed inset-0 cursor-default" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        className={cx(
          'relative w-full rounded-xl border border-ink-700 bg-ink-900 shadow-2xl shadow-black/50',
          wide ? 'max-w-2xl' : 'max-w-lg',
        )}
      >
        <div className="flex items-center justify-between border-b border-ink-800 px-5 py-3.5">
          <h2 className="text-[15px] font-semibold text-ink-100">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-ink-500 hover:text-ink-200"
            aria-label="close"
          >
            ✕
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  )
}

export function ErrorNote({ error }: { error?: string }) {
  if (!error) return null
  return (
    <p className="rounded-md border border-rose-900/70 bg-rose-950/40 px-3 py-2 text-[12px] text-rose-300">
      {error}
    </p>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="flex h-full min-h-40 items-center justify-center p-8 text-center text-[13px] text-ink-500">
      {children}
    </div>
  )
}
