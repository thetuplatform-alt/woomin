import {
  evaluatePublicShowcaseRequest,
  isPublicShowcaseModeEnabled,
} from '@/lib/public-showcase-policy'

describe('public showcase server policy', () => {
  it('is fail-closed by default and requires an explicit false to disable', () => {
    expect(isPublicShowcaseModeEnabled(undefined)).toBe(true)
    expect(isPublicShowcaseModeEnabled('')).toBe(true)
    expect(isPublicShowcaseModeEnabled('0')).toBe(true)
    expect(isPublicShowcaseModeEnabled('true')).toBe(true)
    expect(isPublicShowcaseModeEnabled(' FALSE ')).toBe(false)
  })

  it.each([
    '/',
    '/help',
    '/support',
    '/terms',
    '/privacy',
    '/lumi-series',
    '/lumi-series/today-where-to-go',
    '/lumi-series/lumi-kids-contact-book-v17',
  ])('allows approved public GET and HEAD routes: %s', (pathname) => {
    expect(evaluatePublicShowcaseRequest('GET', pathname)).toEqual({
      allowed: true,
      reason: 'public_page',
    })
    expect(evaluatePublicShowcaseRequest('HEAD', pathname).allowed).toBe(true)
  })

  it('allows only the approved read-only endpoint and display assets', () => {
    expect(evaluatePublicShowcaseRequest('GET', '/api/version').reason).toBe('read_only_endpoint')
    expect(evaluatePublicShowcaseRequest('HEAD', '/api/version').allowed).toBe(true)
    expect(evaluatePublicShowcaseRequest('GET', '/images/og/lumi-series-og-1200x630.png').reason).toBe('static_asset')
    expect(evaluatePublicShowcaseRequest('GET', '/lumi/lumi-hero-lifestyle.png').reason).toBe('static_asset')
    expect(evaluatePublicShowcaseRequest('GET', encodeURI('/螢幕擷取畫面 2026-08-26 232636.png')).reason).toBe('static_asset')
  })

  it.each([
    '/login',
    '/register',
    '/forgot-password',
    '/reset-password',
    '/admin',
    '/admin/users',
    '/my-services',
    '/my-courses',
    '/courses/course/lessons/lesson',
    '/checkout',
    '/api/auth/session',
    '/api/payment/create',
    '/api/payment/order-status',
    '/api/lesson/tool-embed/lesson/origin/token',
    '/api/cron/subscription-maintenance',
    '/lumi-series/launch/today-where-to-go',
    '/lesson-tool/lesson/origin',
  ])('blocks direct access to non-showcase routes: %s', (pathname) => {
    expect(evaluatePublicShowcaseRequest('GET', pathname).allowed).toBe(false)
  })

  it.each(['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'])('blocks %s on public pages and read-only endpoints', (method) => {
    expect(evaluatePublicShowcaseRequest(method, '/').allowed).toBe(false)
    expect(evaluatePublicShowcaseRequest(method, '/help').allowed).toBe(false)
    expect(evaluatePublicShowcaseRequest(method, '/api/version').allowed).toBe(false)
  })

  it.each([
    '/h%65lp',
    '/lumi-series%2Flaunch%2Ftoday-where-to-go',
    '/lumi-series/%2e%2e/admin',
    '/lumi-series/%5cadmin',
    '//help',
    '/help\\admin',
    '/help\0',
  ])('rejects encoded or ambiguous route bypasses: %s', (pathname) => {
    expect(evaluatePublicShowcaseRequest('GET', pathname)).toEqual({
      allowed: false,
      reason: 'unsafe_path',
    })
  })

  it.each([
    '/api/payment/notify',
    '/api/payment/return',
    '/api/payment/period-notify',
    '/api/payment/period-return',
  ])('preserves only POST delivery to the verified historical callback: %s', (pathname) => {
    expect(evaluatePublicShowcaseRequest('POST', pathname)).toEqual({
      allowed: true,
      reason: 'verified_payuni_callback',
    })
    expect(evaluatePublicShowcaseRequest('GET', pathname).allowed).toBe(false)
    expect(evaluatePublicShowcaseRequest('PUT', pathname).allowed).toBe(false)
  })
})
