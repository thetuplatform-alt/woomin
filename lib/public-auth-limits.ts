import { createHash } from 'node:crypto'
import { isIP } from 'node:net'

const windowMs = 15 * 60_000
const cooldownMs = 60_000

// Server Actions and Route Handlers may be separate Webpack bundles.
// Share one rolling window per Node process, never raw addresses.
const scope = globalThis as typeof globalThis & {
  publicAuthLimits?: Map<string, number[]>
}
const limits = (scope.publicAuthLimits ??= new Map<string, number[]>())
let nextSweep = 0

function consume(key: string, max: number, cooldown = 0): boolean {
  const now = Date.now()
  const bucket = createHash('sha256').update(key).digest('hex')
  const recent = (limits.get(bucket) ?? []).filter(t => now - t < windowMs)
  if (recent.length >= max || (recent.length && now - recent[recent.length - 1] < cooldown)) {
    return false
  }
  if (now >= nextSweep) {
    for (const [id, times] of limits) {
      if (now - times[times.length - 1] >= windowMs) limits.delete(id)
    }
    nextSweep = now + 60_000
  }
  if (limits.size >= 50_000 && !limits.has(bucket)) return false
  recent.push(now)
  limits.set(bucket, recent)
  return true
}

function clientIp(headers: Pick<Headers, 'get'>) {
  const ip = headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || headers.get('x-real-ip')?.trim() || headers.get('cf-connecting-ip')?.trim() || ''
  if (isIP(ip) === 6) return new URL(`http://[${ip}]`).hostname
  return isIP(ip) === 4 ? ip : 'unknown'
}

export function allowRegistration(headers: Pick<Headers, 'get'>) {
  return consume(`register:${clientIp(headers)}`, 5)
}

export function allowResetRequest(headers: Pick<Headers, 'get'>, email: string) {
  return consume(`reset-ip:${clientIp(headers)}`, 10)
    && consume(`reset-email:${email.trim().toLowerCase()}`, 3, cooldownMs)
}
