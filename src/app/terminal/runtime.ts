import { resolvePlatformCommand } from '@/app/tauri/command'
import { isTauri } from '@/app/tauri/env'

export type TerminalExit = { code: number | null; signal?: number | string | null }

export type TerminalProcess = {
  write(data: string): Promise<void>
  interrupt(): Promise<void>
  kill(): Promise<void>
}

type TerminalProcessOptions = {
  command: string
  onOutput: (data: string, stream: 'stdout' | 'stderr') => void
  onClose: (exit: TerminalExit) => void
  onError: (error: Error) => void
}

const DEV_TERMINAL_ROUTE = '/__openpencil_terminal'

function decodeChunk(raw: Uint8Array | number[] | string): string {
  if (typeof raw === 'string') return raw
  return new TextDecoder().decode(raw instanceof Uint8Array ? raw : new Uint8Array(raw))
}

function browserTerminalSupported(): boolean {
  return import.meta.env.DEV && typeof fetch === 'function' && typeof ReadableStream !== 'undefined'
}

async function startTauriProcess(options: TerminalProcessOptions): Promise<TerminalProcess> {
  const { Command } = await import('@tauri-apps/plugin-shell')
  const isWindows = typeof navigator !== 'undefined' && navigator.userAgent.includes('Windows')
  const resolved = isWindows
    ? resolvePlatformCommand('cmd', ['/d', '/s', '/c', options.command])
    : resolvePlatformCommand('sh', ['-lc', options.command])
  const command = Command.create(resolved.command, resolved.args, { encoding: 'raw', env: {} })
  command.stdout.on('data', (raw: Uint8Array | number[] | string) => {
    options.onOutput(decodeChunk(raw), 'stdout')
  })
  command.stderr.on('data', (raw: Uint8Array | number[] | string) => {
    options.onOutput(decodeChunk(raw), 'stderr')
  })
  command.on('close', (event) => {
    options.onClose({ code: event.code, signal: event.signal })
  })
  command.on('error', (event) => {
    options.onError(new Error(String(event)))
  })
  const child = await command.spawn()
  return {
    write(data) {
      return child.write(Array.from(new TextEncoder().encode(data)))
    },
    interrupt() {
      return child.kill()
    },
    kill() {
      return child.kill()
    }
  }
}

async function readBrowserEvents(
  response: Response,
  options: TerminalProcessOptions
): Promise<void> {
  if (!response.ok || !response.body) {
    throw new Error(`Terminal stream unavailable (${response.status}).`)
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let result = await reader.read()
  while (!result.done) {
    buffer += decoder.decode(result.value, { stream: true })
    const events = buffer.split('\n\n')
    buffer = events.pop() ?? ''
    for (const event of events) {
      const dataLine = event.split('\n').find((line) => line.startsWith('data: '))
      if (!dataLine) continue
      const payload = JSON.parse(dataLine.slice(6)) as
        | { type: 'output'; stream: 'stdout' | 'stderr'; data: string }
        | { type: 'close'; code: number | null; signal: string | null }
        | { type: 'error'; message: string }
      if (payload.type === 'output') options.onOutput(payload.data, payload.stream)
      else if (payload.type === 'close') options.onClose(payload)
      else options.onError(new Error(payload.message))
    }
    result = await reader.read()
  }
}

async function startBrowserProcess(options: TerminalProcessOptions): Promise<TerminalProcess> {
  const headers = {
    Authorization: `Bearer ${__OPENPENCIL_LOCAL_AUTOMATION_TOKEN__}`,
    'Content-Type': 'application/json'
  }
  const startResponse = await fetch(`${DEV_TERMINAL_ROUTE}/start`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ interactive: false, command: options.command })
  })
  if (!startResponse.ok) {
    throw new Error(`Terminal could not start (${startResponse.status}).`)
  }
  const { sessionId } = (await startResponse.json()) as { sessionId?: string }
  if (!sessionId) throw new Error('Terminal session did not return an id.')

  void fetch(`${DEV_TERMINAL_ROUTE}/stream?id=${encodeURIComponent(sessionId)}`, {
    headers: { Authorization: headers.Authorization }
  })
    .then((response) => readBrowserEvents(response, options))
    .catch((error: unknown) =>
      options.onError(error instanceof Error ? error : new Error(String(error)))
    )

  return {
    async write(data) {
      const response = await fetch(
        `${DEV_TERMINAL_ROUTE}/input?id=${encodeURIComponent(sessionId)}`,
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ data })
        }
      )
      if (!response.ok) throw new Error(`Terminal input failed (${response.status}).`)
    },
    async interrupt() {
      await fetch(`${DEV_TERMINAL_ROUTE}/stop?id=${encodeURIComponent(sessionId)}`, {
        method: 'POST',
        headers
      })
    },
    async kill() {
      await fetch(`${DEV_TERMINAL_ROUTE}/stop?id=${encodeURIComponent(sessionId)}`, {
        method: 'POST',
        headers
      })
    }
  }
}

export async function startTerminalProcess(
  options: TerminalProcessOptions
): Promise<TerminalProcess> {
  if (isTauri()) return startTauriProcess(options)
  if (browserTerminalSupported()) return startBrowserProcess(options)
  throw new Error(
    'Le terminal réel est disponible dans l’application desktop ou en développement local.'
  )
}
