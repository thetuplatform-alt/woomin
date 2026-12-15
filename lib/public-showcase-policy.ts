export const PUBLIC_SHOWCASE_DISABLED_BODY = Object.freeze({
  error: 'public_showcase_only',
})

const PUBLIC_PAGE_PATHS = new Set([
  '/',
  '/help',
  '/support',
  '/terms',
  '/privacy',
  '/lumi-series',
])

const READ_ONLY_ENDPOINTS = new Set(['/api/version'])

const PAYUNI_CALLBACK_PATHS = new Set([
  '/api/payment/notify',
  '/api/payment/return',
  '/api/payment/period-notify',
  '/api/payment/period-return',
])

const APPROVED_ASSET_PREFIXES = ['/images/', '/lumi/', '/lordicon/']
const APPROVED_ROOT_ASSETS = new Set([
  '/apple-touch-icon.png',
  '/favicon-16.png',
  '/favicon-32.png',
  '/favicon-48.png',
  '/favicon.ico',
  '/螢幕擷取畫面 2026-08-26 232636.png',
])
const STATIC_ASSET_EXTENSION = /\.(?:avif|css|gif|ico|jpe?g|js|json|map|png|svg|webp|woff2?|ttf|otf)$/i
const LUMI_DETAIL_PATH = /^\/lumi-series\/[a-z0-9]+(?:-[a-z0-9]+)*$/

export type PublicShowcaseRequestDecision = Readonly<{
  allowed: boolean
  reason:
    | 'public_page'
    | 'read_only_endpoint'
    | 'static_asset'
    | 'verified_payuni_callback'
    | 'blocked_method'
    | 'blocked_path'
    | 'unsafe_path'
}>

/**
 * Showcase mode is deliberately on by default. A later launch phase must make
 * the explicit, reviewed choice PUBLIC_SHOWCASE_MODE=false to expose anything
 * outside the public allowlist.
 */
export function isPublicShowcaseModeEnabled(
  value: string | undefined = process.env.PUBLIC_SHOWCASE_MODE
): boolean {
  return value?.trim().toLowerCase() !== 'false'
}

function decodeApprovedRootAsset(pathname: string): string | null {
  try {
    const decoded = decodeURIComponent(pathname)
    return APPROVED_ROOT_ASSETS.has(decoded) ? decoded : null
  } catch {
    return null
  }
}

function isUnsafePath(pathname: string): boolean {
  if (!pathname.startsWith('/') || pathname.includes('\\') || pathname.includes('\0')) {
    return true
  }
  if (pathname.includes('//')) return true
  if (pathname.includes('%') && !decodeApprovedRootAsset(pathname)) return true
  return false
}

function isApprovedStaticAsset(pathname: string): boolean {
  const decodedRootAsset = decodeApprovedRootAsset(pathname)
  if (decodedRootAsset) return true
  if (pathname.startsWith('/_next/static/') || pathname === '/_next/image') return true
  return APPROVED_ASSET_PREFIXES.some(
    (prefix) => pathname.startsWith(prefix) && STATIC_ASSET_EXTENSION.test(pathname)
  )
}

export function evaluatePublicShowcaseRequest(
  method: string,
  pathname: string
): PublicShowcaseRequestDecision {
  const normalizedMethod = method.toUpperCase()

  if (isUnsafePath(pathname)) return { allowed: false, reason: 'unsafe_path' }

  if (PAYUNI_CALLBACK_PATHS.has(pathname)) {
    return normalizedMethod === 'POST'
      ? { allowed: true, reason: 'verified_payuni_callback' }
      : { allowed: false, reason: 'blocked_method' }
  }

  if (normalizedMethod !== 'GET' && normalizedMethod !== 'HEAD') {
    return { allowed: false, reason: 'blocked_method' }
  }

  if (READ_ONLY_ENDPOINTS.has(pathname)) {
    return { allowed: true, reason: 'read_only_endpoint' }
  }

  if (PUBLIC_PAGE_PATHS.has(pathname) || LUMI_DETAIL_PATH.test(pathname)) {
    return { allowed: true, reason: 'public_page' }
  }

  if (isApprovedStaticAsset(pathname)) {
    return { allowed: true, reason: 'static_asset' }
  }

  return { allowed: false, reason: 'blocked_path' }
}
