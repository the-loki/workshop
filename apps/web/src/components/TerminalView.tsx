import { FitAddon } from '@xterm/addon-fit'
import { Terminal } from '@xterm/xterm'
import { useEffect, useRef, useState } from 'react'
import { api } from '../api.ts'
import { useI18n } from '../i18n.tsx'
import { terminalTheme, useTheme } from '../theme.tsx'

export type TermMode = 'fit' | 'watch'

const BASE = import.meta.env.VITE_FACTORY_API ?? ''

function socketUrl(address: string, q: Record<string, string | number>): string {
  const origin = BASE || window.location.origin
  const params = new URLSearchParams(Object.entries(q).map(([k, v]) => [k, String(v)]))
  return `${origin.replace(/^http/, 'ws')}/api/terminals/${address}/attach?${params}`
}

/**
 * A real terminal in the page. While the session runs it streams the agent's terminal live:
 * `fit` resizes that terminal to this panel and lets you type; `watch` only looks, scaling its own size to fit.
 * Once the session ended it shows the saved transcript.
 */
export function TerminalView({
  runId,
  seq,
  address,
  live,
  mode,
}: {
  runId: string
  seq: number
  address?: string
  live: boolean
  mode: TermMode
}) {
  const { t } = useI18n()
  const { theme } = useTheme()
  const box = useRef<HTMLDivElement>(null)
  const termRef = useRef<Terminal | null>(null)
  const [state, setState] = useState<'connecting' | 'live' | 'closed' | 'transcript'>('connecting')

  // The theme is applied by the effect below, so switching it does not reconnect.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reconnect only when the terminal or mode changes
  useEffect(() => {
    const el = box.current
    if (!el) return
    const term = new Terminal({
      fontFamily: '"Geist Mono Variable", "JetBrains Mono", ui-monospace, monospace',
      fontSize: 13,
      lineHeight: 1.15,
      cursorBlink: mode === 'fit',
      disableStdin: !(live && mode === 'fit'),
      scrollback: 5000,
      allowProposedApi: true,
      theme: terminalTheme(theme),
    })
    const fit = new FitAddon()
    term.loadAddon(fit)
    term.open(el)
    termRef.current = term

    let ws: WebSocket | undefined
    let disposed = false
    let retry: ReturnType<typeof setTimeout> | undefined
    let fixed: { cols: number; rows: number } | undefined

    /** Watch mode: keep the remote size; fit its width and scroll the rest. */
    const scaleToFit = () => {
      if (!fixed) return
      const byWidth = (el.clientWidth - 8) / (fixed.cols * 0.6)
      term.options.fontSize = Math.max(7, Math.min(14, Math.floor(byWidth * 2) / 2))
    }

    const layout = () => {
      if (mode === 'fit' || !live) fit.fit()
      else scaleToFit()
    }
    const ro = new ResizeObserver(() => layout())
    ro.observe(el)

    if (!live || !address) {
      setState('transcript')
      fit.fit()
      api
        .screen(runId, seq)
        .then((r) => {
          if (!disposed) term.write((r.text || '—').replace(/\n/g, '\r\n'))
        })
        .catch(() => {})
    } else {
      const connect = () => {
        setState('connecting')
        fit.fit()
        ws = new WebSocket(
          socketUrl(address, { cols: term.cols, rows: term.rows, observe: mode === 'watch' ? 1 : 0 }),
        )
        ws.binaryType = 'arraybuffer'
        ws.onopen = () => {
          setState('live')
          term.reset()
        }
        ws.onmessage = (ev) => {
          if (typeof ev.data === 'string') {
            const m = JSON.parse(ev.data) as { t: string; cols: number; rows: number }
            if (m.t === 'size') {
              fixed = { cols: m.cols, rows: m.rows }
              term.resize(m.cols, m.rows)
              scaleToFit()
            }
            return
          }
          term.write(new Uint8Array(ev.data as ArrayBuffer))
        }
        ws.onclose = () => {
          if (disposed) return
          setState('closed')
          retry = setTimeout(connect, 2500)
        }
      }
      connect()
      term.onData((d) => {
        if (mode === 'fit' && ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: 'd', d }))
      })
      term.onResize(({ cols, rows }) => {
        if (mode === 'fit' && ws?.readyState === WebSocket.OPEN)
          ws.send(JSON.stringify({ t: 'r', c: cols, r: rows }))
      })
    }

    return () => {
      disposed = true
      clearTimeout(retry)
      ro.disconnect()
      ws?.close()
      term.dispose()
      termRef.current = null
    }
  }, [runId, seq, address, live, mode])

  useEffect(() => {
    // The provider sets data-theme in its own effect, which runs after this one: read the tokens a frame later.
    const id = requestAnimationFrame(() => {
      if (termRef.current) termRef.current.options.theme = terminalTheme(theme)
    })
    return () => cancelAnimationFrame(id)
  }, [theme])

  return (
    <div className="relative flex min-h-0 flex-1 flex-col bg-term">
      <div
        className={
          live && mode === 'watch'
            ? 'min-h-0 flex-1 overflow-auto pt-2.5 pr-1 pb-1 pl-3'
            : 'min-h-0 flex-1 overflow-hidden pt-2.5 pr-1 pb-1 pl-3'
        }
      >
        <div ref={box} className={live && mode === 'watch' ? 'w-full' : 'h-full w-full'} />
      </div>
      {state !== 'transcript' && state !== 'live' && (
        <div className="absolute top-3 right-4 rounded-full border border-line bg-panel/90 px-2.5 py-0.5 font-mono text-[11px] text-muted">
          {state === 'connecting' ? t.connecting : t.reconnecting}
        </div>
      )}
    </div>
  )
}
