import { AsyncLocalStorage } from 'node:async_hooks'
const requestContext=new AsyncLocalStorage<string>()
export const withLogContext=<T>(requestId:string,fn:()=>T):T=>requestContext.run(requestId,fn)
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
  const payload = { ts: ts(), level, event, ...(requestContext.getStore()?{request_id:requestContext.getStore()}:{}), ...(redactDiagnostic(serialize(data)) as Record<string,unknown>) }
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

/** Diagnostic payloads are bounded and redact configured credentials and common token formats. */
export function redactDiagnostic(value:unknown):unknown {
  const secrets=Object.entries(process.env).filter(([k,v])=>/KEY|TOKEN|SECRET|PASSWORD|AUTH/i.test(k)&&typeof v==='string'&&v.length>=6).flatMap(([,v])=>[v!,...v!.split(/[\s,]+/).filter(part=>part.length>=6)])
  const clean=(s:string)=>{for(const secret of secrets)s=s.split(secret).join('[redacted]');return s.replace(/\b(?:sk-or-v1-[\w-]+|Bearer\s+[\w.\-]+|CG-[\w-]+)\b/gi,'[redacted]').slice(0,12000)}
  function walk(v:any,depth=0):any {if(depth>8)return '[depth limit]';if(typeof v==='string'){try{const parsed=JSON.parse(v);if(parsed&&typeof parsed==='object')return walk(parsed,depth+1)}catch{}return clean(v)}if(v instanceof Error)return {name:v.name,message:clean(v.message),stack:clean(v.stack??'')};if(Array.isArray(v))return v.slice(0,300).map(x=>walk(x,depth+1));if(v&&typeof v==='object')return Object.fromEntries(Object.entries(v).map(([k,x])=>[k,/api.?key|authorization|password|secret|wallet|tokenAddress/i.test(k)&&!/^tokenAddress$/i.test(k)?'[redacted]':walk(x,depth+1)]));return v}
  return walk(value)
}
