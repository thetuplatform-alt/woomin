import fs from 'node:fs'
import path from 'node:path'
import { getPublishedLumiProduct, listPublishedLumiTools } from '@/lib/lumi-tools'
import { MVP_ALLOWED_LUMI_EXTERNAL_WEB_APP_SLUGS } from '@/lib/mvp-server-policy'
import { prisma } from '@/lib/prisma'
import {
  BESTAPPSTORE_OG_IMAGE_PATH,
  LUMI_SERIES_DESCRIPTION,
  LUMI_SERIES_OG_IMAGE_PATH,
  LUMI_SERIES_SOCIAL_METADATA,
  LUMI_SERIES_TITLE,
  LUMI_SERIES_URL,
  NORMAL_LOGIN_METADATA,
  resolveLoginPageMetadata,
} from '@/lib/site-social-metadata'

jest.mock('server-only', () => ({}), { virtual: true })
jest.mock('@/lib/prisma', () => ({
  prisma: { tool: { findMany: jest.fn(async () => []), findFirst: jest.fn(async () => null) } },
}))

const root = process.cwd()

function readProjectFile(filePath: string) {
  return fs.readFileSync(path.join(root, filePath), 'utf8')
}

function readPngDimensions(filePath: string) {
  const file = fs.readFileSync(path.join(root, filePath))
  return {
    width: file.readUInt32BE(16),
    height: file.readUInt32BE(20),
  }
}

describe('BestAppStore and Lumi social metadata', () => {
  it('ships the approved 1200x630 social preview assets', () => {
    expect(BESTAPPSTORE_OG_IMAGE_PATH).toBe(
      '/images/og/bestappstore-og-1200x630.png'
    )
    expect(LUMI_SERIES_OG_IMAGE_PATH).toBe(
      '/images/og/lumi-series-og-1200x630.png'
    )
    expect(readPngDimensions(`public${BESTAPPSTORE_OG_IMAGE_PATH}`)).toEqual({
      width: 1200,
      height: 630,
    })
    expect(readPngDimensions(`public${LUMI_SERIES_OG_IMAGE_PATH}`)).toEqual({
      width: 1200,
      height: 630,
    })
  })

  it('defines the complete Lumi Series canonical, Open Graph, and Twitter contract', () => {
    expect(LUMI_SERIES_SOCIAL_METADATA).toMatchObject({
      title: { absolute: LUMI_SERIES_TITLE },
      description: LUMI_SERIES_DESCRIPTION,
      alternates: { canonical: LUMI_SERIES_URL },
      openGraph: {
        type: 'website',
        url: LUMI_SERIES_URL,
        title: LUMI_SERIES_TITLE,
        description: LUMI_SERIES_DESCRIPTION,
        images: [
          {
            url: LUMI_SERIES_OG_IMAGE_PATH,
            width: 1200,
            height: 630,
          },
        ],
      },
      twitter: {
        card: 'summary_large_image',
        title: LUMI_SERIES_TITLE,
        description: LUMI_SERIES_DESCRIPTION,
        images: [LUMI_SERIES_OG_IMAGE_PATH],
      },
    })
  })

  it.each([
    { params: { returnTo: '/lumi-series' }, label: 'returnTo' },
    { params: { callbackUrl: '/lumi-series' }, label: 'callbackUrl' },
  ])('uses Lumi metadata for a safe exact $label intent', ({ params }) => {
    expect(resolveLoginPageMetadata(params)).toEqual(
      LUMI_SERIES_SOCIAL_METADATA
    )
  })

  it.each([
    { params: {}, label: 'no returnTo' },
    { params: { returnTo: '/my-services' }, label: 'another safe route' },
    {
      params: { returnTo: '/lumi-series/today-where-to-go' },
      label: 'a Lumi tool route',
    },
    {
      params: { returnTo: 'https://evil.example/lumi-series' },
      label: 'an external URL',
    },
    {
      params: { returnTo: '//evil.example/lumi-series' },
      label: 'a protocol-relative URL',
    },
    { params: { returnTo: '/lumi-series\\bad' }, label: 'a malformed path' },
  ])('keeps normal Login metadata for $label', ({ params }) => {
    expect(resolveLoginPageMetadata(params)).toEqual(NORMAL_LOGIN_METADATA)
  })

  it('allows public catalog and detail reads only for published active Lumi tools', async () => {
    const catalog = readProjectFile('app/lumi-series/page.tsx')
    const detail = readProjectFile('app/lumi-series/[slug]/page.tsx')
    for (const page of [catalog, detail]) {
      expect(page).not.toMatch(/requireSeriesEntitlement|hasActiveEntitlement|\bredirect\s*\(/)
    }
    expect(catalog).toContain('await listPublishedLumiTools()')
    expect(detail).toContain('await getPublishedLumiProduct(slug)')
    expect(detail).toContain('if (!product) notFound()')

    const where = {
      series: { code: 'LUMI_SERIES', status: 'ACTIVE' },
      status: 'ACTIVE',
      isPublished: true,
    }
    await expect(listPublishedLumiTools()).resolves.toEqual([])
    expect(prisma.tool.findMany).toHaveBeenCalledWith(expect.objectContaining({ where }))
    await expect(getPublishedLumiProduct('unpublished')).resolves.toBeNull()
    expect(prisma.tool.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { ...where, slug: 'unpublished' } })
    )
  })

  it('keeps the entitlement guard on launch and preserves safe login redirects', () => {
    const launch = readProjectFile('app/lumi-series/launch/[slug]/route.ts')
    const guardSource = readProjectFile('lib/entitlement-guard.ts')
    const loginSource = readProjectFile('app/(auth)/login/page.tsx')

    expect(MVP_ALLOWED_LUMI_EXTERNAL_WEB_APP_SLUGS).toEqual([])
    expect(launch).toContain('if (!isMvpLumiExternalWebAppAllowed(slug, tool.runtimeType))')
    expect(launch).toContain('const session = await auth()')
    expect(launch).toContain("tool.requiredEntitlementCode ?? 'LUMI_SERIES'")
    expect(launch).toContain('!session?.user?.id || !(await hasActiveEntitlement(session.user.id, requiredEntitlement))')
    expect(launch).toContain('controlledExternalUrl(tool.launchUrl)')
    expect(launch).toContain("if (url.protocol !== 'https:' || url.username || url.password) return null")
    expect(guardSource).toContain(
      'redirect(`/login?returnTo=${encodeURIComponent(returnTo)}`)'
    )
    expect(loginSource).toContain(
      'resolveLoginPageMetadata({ returnTo, callbackUrl })'
    )
    expect(loginSource).not.toContain("startsWith('/lumi-series')")
  })

  it('wires the approved BestAppStore image into Homepage metadata', () => {
    const homeSource = readProjectFile('app/(home)/page.tsx')
    expect(homeSource).toContain('url: BESTAPPSTORE_OG_IMAGE_PATH')
    expect(homeSource).toContain('images: [BESTAPPSTORE_OG_IMAGE_PATH]')
  })
})
