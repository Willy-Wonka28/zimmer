type Level = 'debug' | 'info' | 'warn' | 'error'

function ts() {
  return new Date().toISOString()
}

function serialize(data: Record<string, unknown> = {}) {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(data)) {
    if (v instanceof Error) out[k] = { message: v.message, name: v.name, stack: v.stack }
    else out[k] = v
  }
  return out
}

function emit(level: Level, event: string, data: Record<string, unknown> = {}) {
  const payload = { ts: ts(), level, event, ...serialize(data) }
  const line = JSON.stringify(payload)
  if (level === 'error') console.error(line)
  else if (level === 'warn') console.warn(line)
  else console.log(line)
}

export const log = {
  debug: (event: string, data?: Record<string, unknown>) => emit('debug', event, data),
  info: (event: string, data?: Record<string, unknown>) => emit('info', event, data),
  warn: (event: string, data?: Record<string, unknown>) => emit('warn', event, data),
  error: (event: string, data?: Record<string, unknown>) => emit('error', event, data),
}

export function preview(text: unknown, max = 120) {
  const s = String(text ?? '').replace(/\s+/g, ' ').trim()
  return s.length > max ? `${s.slice(0, max)}...` : s
}

export function mask(value: unknown, keep = 4) {
  const s = String(value ?? '')
  if (!s) return ''
  if (s.length <= keep * 2) return `${s.slice(0, 2)}***`
  return `${s.slice(0, keep)}...${s.slice(-keep)}`
}
