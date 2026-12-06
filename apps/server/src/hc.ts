// herdr-core (hc) client: agents run in persistent hc terminals that a person can attach to at any time.
import { execFile } from 'node:child_process'

export interface TerminalInfo {
  address: string
  name: string | null
  state: 'live' | 'finished'
  /** Status an agent reports over OSC 7501; plain programs report none. */
  status: 'idle' | 'working' | 'done' | 'blocked' | 'error' | null
  turn: number
  exitCode: number | null
  cols?: number
  rows?: number
}

/** Terminal operations the engine depends on; tests substitute a fake. */
export interface TerminalDriver {
  run(opts: { name: string; cwd: string; argv: string[]; labels?: Record<string, string> }): Promise<string>
  get(address: string): Promise<TerminalInfo | null>
  read(address: string, lines?: number): Promise<string>
  send(address: string, text: string): Promise<void>
  keys(address: string, keys: string[]): Promise<void>
  interrupt(address: string): Promise<void>
  kill(address: string): Promise<void>
  remove(address: string): Promise<void>
}

const HC_BIN = process.env.HC_BIN ?? 'hc'

/** An hc failure with its stable `kind` (e.g. `not_found`, `unavailable`). */
export class HcError extends Error {
  readonly kind: string
  constructor(kind: string, message: string) {
    super(message)
    this.kind = kind
  }
}

function hc(args: string[], timeoutMs = 30_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(HC_BIN, args, { timeout: timeoutMs, maxBuffer: 32 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (!err) return resolve(stdout)
      let kind = 'failed'
      let message = stderr.trim() || err.message
      try {
        const e = (JSON.parse(stdout) as { error?: { kind?: string; message?: string } }).error
        if (e?.kind) kind = e.kind
        if (e?.message) message = e.message
      } catch {}
      reject(new HcError(kind, `hc ${args[0]} failed: ${message}`))
    })
  })
}

/** `--json` goes right after the subcommand: anything after `--` belongs to the launched program. */
async function hcJson<T>(args: string[]): Promise<T> {
  const [cmd, ...rest] = args
  return JSON.parse(await hc([cmd, '--json', ...rest])) as T
}

interface RawTerminal {
  address: string
  name: string | null
  state: 'live' | 'finished'
  status?: { state?: TerminalInfo['status'] } | null
  turn: number
  exit_code: number | null
}

export const hcDriver: TerminalDriver = {
  async run({ name, cwd, argv, labels = {} }) {
    const labelArgs = Object.entries(labels).flatMap(([k, v]) => ['--label', `${k}=${v}`])
    // --no-parent: the terminal belongs to hc and outlives this server process.
    const res = await hcJson<{ address: string }>([
      'run',
      '--bg',
      '--no-parent',
      '--no-notify',
      '--name',
      name,
      '--cwd',
      cwd,
      ...labelArgs,
      '--',
      ...argv,
    ])
    return res.address
  },
  /** null only when hc says the terminal does not exist; transient failures throw. */
  async get(address) {
    try {
      const t = await hcJson<RawTerminal & { cols: number; rows: number }>(['get', address])
      return {
        address: t.address,
        name: t.name,
        state: t.state,
        status: t.status?.state ?? null,
        turn: t.turn,
        exitCode: t.exit_code,
        cols: t.cols,
        rows: t.rows,
      }
    } catch (err) {
      if (err instanceof HcError && err.kind === 'not_found') return null
      throw err
    }
  },
  async read(address, lines = 400) {
    const res = await hcJson<{ text: string }>(['read', address, '--lines', String(lines)])
    return res.text
  },
  async send(address, text) {
    await hc(['send', '--json', address, text], 120_000)
  },
  async keys(address, keys) {
    await hc(['keys', '--json', address, ...keys])
  },
  async interrupt(address) {
    await hc(['interrupt', '--json', address])
  },
  async kill(address) {
    await hc(['kill', '--json', address]).catch(() => {})
  },
  async remove(address) {
    await hc(['rm', '--json', address]).catch(() => {})
  },
}
