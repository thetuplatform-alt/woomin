jest.mock('@/lib/auth', () => ({ auth: jest.fn() }))
jest.mock('@/lib/app-url', () => ({ resolveAppUrl: jest.fn() }))
jest.mock('@/lib/entitlements', () => ({ hasActiveEntitlement: jest.fn() }))
jest.mock('@/lib/lumi-tools', () => ({ getPublishedLumiToolBySlug: jest.fn() }))
jest.mock('@/lib/mvp-server-policy', () => ({ isMvpLumiExternalWebAppAllowed: jest.fn() }))

import { NextRequest } from 'next/server'
import { GET } from '@/app/lumi-series/launch/[slug]/route'
import { resolveAppUrl } from '@/lib/app-url'
import { auth } from '@/lib/auth'
import { hasActiveEntitlement } from '@/lib/entitlements'
import { getPublishedLumiToolBySlug } from '@/lib/lumi-tools'
import { isMvpLumiExternalWebAppAllowed } from '@/lib/mvp-server-policy'

const mockedResolveAppUrl = resolveAppUrl as jest.Mock
const mockedAuth = auth as jest.Mock
const mockedHasEntitlement = hasActiveEntitlement as jest.Mock
const mockedGetTool = getPublishedLumiToolBySlug as jest.Mock
const mockedLaunchAllowed = isMvpLumiExternalWebAppAllowed as jest.Mock

const canonicalAppUrl = 'https://bestappstore.co.uk'
const internalAppUrl = 'https://0.0.0.0:8080'
const skillSlugs = [
  'line-sticker-planner',
  'ai-product-social-sales-studio',
  'ai-business-message-assistant',
] as const

const externalTool = {
  slug: 'today-where-to-go',
  runtimeType: 'EXTERNAL_WEB_APP',
  status: 'ACTIVE',
  isPublished: true,
  requiresLogin: true,
  requiredEntitlementCode: 'LUMI_SERIES',
  launchUrl: 'https://lumi-north-travel.yangchingyuan.chatgpt.site/',
  detailUrl: null,
}

function callRoute(slug = externalTool.slug, origin = internalAppUrl) {
  return GET(new NextRequest(`${origin}/lumi-series/launch/${slug}`), {
    params: Promise.resolve({ slug }),
  })
}

describe('GET /lumi-series/launch/[slug]', () => {
  beforeEach(() => {
    jest.clearAllMocks()
    mockedResolveAppUrl.mockResolvedValue(canonicalAppUrl)
    mockedGetTool.mockResolvedValue(externalTool)
    mockedLaunchAllowed.mockReturnValue(true)
    mockedAuth.mockResolvedValue({ user: { id: 'user_1' } })
    mockedHasEntitlement.mockResolvedValue(true)
  })

  it('redirects an unauthenticated allowlisted external app to canonical login', async () => {
    mockedAuth.mockResolvedValue(null)
    const response = await callRoute()
    const location = response.headers.get('location')

    expect(response.status).toBe(307)
    expect(location).toBe(
      `${canonicalAppUrl}/login?returnTo=%2Flumi-series%2Flaunch%2F${externalTool.slug}`
    )
    expect(new URL(location!)).toMatchObject({
      protocol: 'https:',
      hostname: 'bestappstore.co.uk',
      port: '',
    })
    expect(location).not.toContain('0.0.0.0')
    expect(location).not.toContain(':8080')
  })

  it('rejects an external app that is not in the phase-one allowlist before auth', async () => {
    mockedLaunchAllowed.mockReturnValue(false)
    const response = await callRoute()
    expect(response.status).toBe(404)
    await expect(response.json()).resolves.toEqual({ error: 'tool_not_available' })
    expect(mockedAuth).not.toHaveBeenCalled()
    expect(mockedHasEntitlement).not.toHaveBeenCalled()
  })

  it.each(skillSlugs)('keeps Skill Runtime %s unavailable', async (slug) => {
    mockedGetTool.mockResolvedValue({
      ...externalTool,
      slug,
      runtimeType: 'SKILL_RUNTIME',
      launchUrl: null,
    })
    mockedLaunchAllowed.mockReturnValue(false)
    const response = await callRoute(slug)
    expect(response.status).toBe(404)
    await expect(response.json()).resolves.toEqual({ error: 'tool_not_available' })
  })

  it('denies a signed-in user without the required entitlement', async () => {
    mockedHasEntitlement.mockResolvedValue(false)
    const response = await callRoute()
    expect(response.status).toBe(303)
    expect(response.headers.get('location')).toBe(
      `${canonicalAppUrl}/my-services?access=denied&service=lumi-series`
    )
  })

  it('checks the exact entitlement attached to the tool', async () => {
    mockedGetTool.mockResolvedValue({ ...externalTool, requiredEntitlementCode: 'CIS' })
    mockedHasEntitlement.mockResolvedValue(false)
    const response = await callRoute()
    expect(mockedHasEntitlement).toHaveBeenCalledWith('user_1', 'CIS')
    expect(response.status).toBe(303)
  })

  it('redirects an entitled user to the database-controlled launch URL', async () => {
    const response = await callRoute()
    expect(response.status).toBe(307)
    expect(response.headers.get('location')).toBe(externalTool.launchUrl)
  })

  it('never accepts an external URL from the request', async () => {
    const response = await callRoute('https:%2F%2Fevil.example')
    expect(response.status).toBe(404)
    expect(mockedGetTool).not.toHaveBeenCalled()
  })

  it('keeps a draft tool unavailable', async () => {
    mockedGetTool.mockResolvedValue({
      ...externalTool,
      slug: 'qmeng-avatar',
      status: 'DRAFT',
      isPublished: false,
    })

    const response = await callRoute('qmeng-avatar')
    expect(response.status).toBe(404)
    await expect(response.json()).resolves.toEqual({ error: 'tool_not_found' })
  })

  it.each([
    'http://tool.example/',
    'https://user:password@tool.example/',
  ])('rejects an unsafe external target: %s', async (launchUrl) => {
    mockedGetTool.mockResolvedValue({ ...externalTool, launchUrl })
    const response = await callRoute()
    expect(response.status).toBe(409)
    await expect(response.json()).resolves.toEqual({ error: 'tool_launch_unavailable' })
  })
})
