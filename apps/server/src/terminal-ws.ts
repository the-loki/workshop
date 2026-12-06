// Live terminal view: a WebSocket per viewer, bridged to `hc attach` running in a pseudo-terminal.
// Interactive viewers resize the agent's terminal to fit their window and can type into it;
// observers only watch, at the terminal's own size.
import { spawn } from 'node:child_process'
import type { IncomingMessage, Server } from 'node:http'
import type { Duplex } from 'node:stream'
import { fileURLToPath } from 'node:url'
import { WebSocketServer } from 'ws'
import type { TerminalDriver } from './hc.ts'
import type { Store } from './store.ts'

const BRIDGE = fileURLToPath(new URL('./pty-bridge.py', import.meta.url))
const HC_BIN = process.env.HC_BIN ?? 'hc'
const PATH = /^\/api\/terminals\/([a-z0-9/_-]{1,64})\/attach$/

type ClientMessage = { t: 'd'; d: string } | { t: 'r'; c: number; r: number }

export function attachTerminalSockets(server: Server, store: Store, driver: TerminalDriver): void {
  const wss = new WebSocketServer({ noServer: true })

  server.on('upgrade', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const address = url.pathname.match(PATH)?.[1]
    // Only terminals this factory started can be opened.
    const known = address && store.state.runs.some((r) => r.sessions.some((s) => s.terminal === address))
    if (!known) {
      socket.destroy()
      return
    }
    wss.handleUpgrade(req, socket, head, async (ws) => {
      const observe = url.searchParams.get('observe') === '1'
      let cols = Number(url.searchParams.get('cols')) || 120
      let rows = Number(url.searchParams.get('rows')) || 36
      if (observe) {
        // Watch at the terminal's own size; the viewer scales to fit.
        const info = await driver.get(address).catch(() => null)
        cols = info?.cols ?? cols
        rows = info?.rows ?? rows
        ws.send(JSON.stringify({ t: 'size', cols, rows }))
      }
      const args = ['attach', ...(observe ? ['--observe'] : []), address]
      const bridge = spawn('python3', ['-I', BRIDGE, String(cols), String(rows), HC_BIN, ...args], {
        stdio: ['pipe', 'pipe', 'ignore', 'pipe'],
      })
      const control = bridge.stdio[3] as NodeJS.WritableStream
      const stdin = bridge.stdin as NodeJS.WritableStream
      ;(bridge.stdout as NodeJS.ReadableStream).on('data', (chunk: Buffer) => {
        if (ws.readyState === ws.OPEN) ws.send(chunk)
      })
      bridge.on('exit', () => ws.close())
      ws.on('message', (raw, isBinary) => {
        if (isBinary || observe) return
        let m: ClientMessage
        try {
          m = JSON.parse(raw.toString()) as ClientMessage
        } catch {
          return
        }
        if (m.t === 'd') stdin.write(m.d)
        else if (m.t === 'r' && Number.isInteger(m.c) && Number.isInteger(m.r))
          control.write(`${m.c} ${m.r}\n`)
      })
      ws.on('close', () => bridge.kill('SIGTERM'))
    })
  })
}
