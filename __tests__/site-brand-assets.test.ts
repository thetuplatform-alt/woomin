import fs from 'node:fs'
import path from 'node:path'
import { unstable_doesMiddlewareMatch } from 'next/experimental/testing/server'
import { NextFetchEvent } from 'next/dist/server/web/spec-extension/fetch-event'
import { NextRequest } from 'next/server'
import middleware, { config } from '@/middleware'
import {
  DEFAULT_SITE_ICON_PATH,
  resolveSiteIconPath,
} from '@/lib/site-brand-assets'
import { PUBLIC_SITE_DEFAULTS } from '@/lib/site-settings-public-types'

// Run the real middleware callback with an anonymous request, without loading providers.
jest.mock('@/lib/auth.config', () => ({ authConfig: {} }))
jest.mock('next-auth', () => ({
  __esModule: true,
  default: () => ({ auth: (callback: unknown) => callback }),
}))

const root = process.cwd()

function readProjectFile(filePath: string) {
  return fs.readFileSync(path.join(root, filePath), 'utf8')
}

function readPngMetadata(filePath: string) {
  const file = fs.readFileSync(path.join(root, filePath))
  return {
    width: file.readUInt32BE(16),
    height: file.readUInt32BE(20),
    colorType: file[25],
  }
}

function readIcoSizes(filePath: string) {
  const file = fs.readFileSync(path.join(root, filePath))
  const count = file.readUInt16LE(4)
  return Array.from({ length: count }, (_, index) => {
    const offset = 6 + index * 16
    return [file[offset] || 256, file[offset + 1] || 256]
  })
}

describe('site brand assets', () => {
  it('resolves empty and legacy logo values to the approved BestAppStore icon', () => {
    expect(DEFAULT_SITE_ICON_PATH).toBe('/bestappstore-icon.png')
    expect(resolveSiteIconPath()).toBe('/bestappstore-icon.png')
    expect(resolveSiteIconPath('')).toBe('/bestappstore-icon.png')
    expect(resolveSiteIconPath('   ')).toBe('/bestappstore-icon.png')
    expect(resolveSiteIconPath('/icon.png')).toBe('/bestappstore-icon.png')
    expect(resolveSiteIconPath('/icon.svg')).toBe('/bestappstore-icon.png')
    expect(resolveSiteIconPath('https://aiver.me/icon.png', 'https://aiver.me')).toBe('/bestappstore-icon.png')
    expect(resolveSiteIconPath('/uploads/custom-logo.webp')).toBe('/uploads/custom-logo.webp')
    expect(resolveSiteIconPath('https://cdn.example.com/logo.png')).toBe('https://cdn.example.com/logo.png')
  })

  it('uses the approved square icon fallback while branded surfaces use the horizontal logo', () => {
    expect(PUBLIC_SITE_DEFAULTS.siteLogo).toBe('/bestappstore-icon.png')

    const layoutSource = readProjectFile('app/layout.tsx')
    expect(layoutSource).toContain("url: '/favicon-16.png'")
    expect(layoutSource).toContain("url: '/favicon-32.png'")
    expect(layoutSource).toContain("url: '/favicon-48.png'")
    expect(layoutSource).toContain("shortcut: '/favicon.ico'")
    expect(layoutSource).toContain("url: '/apple-touch-icon.png'")
    expect(layoutSource).not.toContain('shareImage || shareLogo || siteIcon')
    expect(layoutSource).not.toContain('shareImage || shareLogo')
    expect(layoutSource).toContain('shareImage || BESTAPPSTORE_OG_IMAGE_PATH')
    expect(layoutSource).not.toContain("icon: siteLogo || '/icon.png'")

    const logoSource = readProjectFile('components/shared/logo.tsx')
    expect(logoSource).toContain("src={siteLogo || DEFAULT_SITE_ICON_PATH}")
    expect(logoSource).not.toContain("siteLogo || '/icon.png'")

    const homeSource = readProjectFile('app/(home)/page.tsx')
    expect(homeSource).toContain('BestAppStoreBrand')
    expect(homeSource).not.toContain('logo: `${appUrl}/icon.png`')

    const authLayoutSource = readProjectFile('app/(auth)/layout.tsx')
    expect(authLayoutSource).toContain('BestAppStoreBrand')
    expect(authLayoutSource).toContain('aria-label="BestAppStore home"')
    expect(authLayoutSource).toContain('href="/"')
  })

  it('ships the approved favicon, Apple, app, and runtime icon sizes', () => {
    expect(readPngMetadata('public/bestappstore-symbol.png')).toEqual({
      width: 1024,
      height: 1024,
      colorType: 6,
    })
    expect(readPngMetadata('public/bestappstore-icon.png')).toEqual({
      width: 512,
      height: 512,
      colorType: 6,
    })
    expect(readPngMetadata('app/icon.png')).toEqual({
      width: 1024,
      height: 1024,
      colorType: 6,
    })
    expect(readPngMetadata('public/favicon-16.png')).toMatchObject({ width: 16, height: 16 })
    expect(readPngMetadata('public/favicon-32.png')).toMatchObject({ width: 32, height: 32 })
    expect(readPngMetadata('public/favicon-48.png')).toMatchObject({ width: 48, height: 48 })
    expect(readPngMetadata('public/apple-touch-icon.png')).toEqual({
      width: 180,
      height: 180,
      colorType: 2,
    })
    expect(readIcoSizes('public/favicon.ico')).toEqual([
      [16, 16],
      [32, 32],
      [48, 48],
    ])

    const compatibilityIcon = readProjectFile('public/icon.svg')
    expect(compatibilityIcon).toContain('/bestappstore-icon.png')
    expect(compatibilityIcon).not.toMatch(/muni/i)

    const sidebarSource = readProjectFile('components/admin/sidebar.tsx')
    expect(sidebarSource).toContain('isActuallyCollapsed ? "/bestappstore-icon.png" : "/bestappstore-logo.png"')
  })

  it('keeps the approved desktop and Lumi logo sizing contract', () => {
    expect(readPngMetadata('public/bestappstore-logo.png')).toMatchObject({
      width: 2160,
      height: 728,
    })

    const brandStyles = readProjectFile('components/shared/bestappstore-brand.module.css')
    expect(brandStyles).toMatch(/\.brand\s*\{[^}]*height:\s*52px;/)
    expect(brandStyles).toMatch(/\.logo\s*\{[^}]*width:\s*auto;[^}]*height:\s*100%;/)
    expect(brandStyles).toMatch(/\.compact\s*\{[^}]*height:\s*38px;/)

    const lumiStyles = readProjectFile('app/lumi-series/lumi-series.module.css')
    expect(lumiStyles).toContain('.lumiBestAppStoreBrand { height: 44px; }')
    expect(lumiStyles).toContain('.lumiBestAppStoreBrandCompact { height: 34px; }')
  })

  it('matches protected routes and enforces emergency restrictions even on asset-like paths', async () => {
    const matches = (url: string) => unstable_doesMiddlewareMatch({ config, nextConfig: {}, url })
    const invoke = async (path: string, method = 'GET') => {
      expect(matches(path)).toBe(true)
      const request = new NextRequest(new URL(path, 'https://test.invalid'), { method })
      return middleware(request, new NextFetchEvent({ request, page: path, context: undefined }))
    }
    const restricted = [
      '/admin', '/admin/users', '/my-services', '/courses/example/lessons/1',
      '/login', '/register', '/forgot-password', '/lumi-series/launch/where-to-eat',
      '/api/admin/users', '/api/member', '/api/payment/create', '/admin/private.svg', '/api/private.png',
    ]
    const assets = ['/images/logo.svg', '/lumi/banner.png']
    for (const path of ['/_next/static/chunks/main.js', '/_next/image', '/favicon.ico']) {
      expect(matches(path)).toBe(false)
    }

    const env = jest.replaceProperty(process, 'env', { ...process.env, PUBLIC_SHOWCASE_MODE: 'false' })
    try {
      for (const path of ['/admin', '/admin/users', '/courses/example/lessons/1']) {
        const response = await invoke(path)
        const location = new URL(response?.headers.get('location') ?? '')
        expect(location.origin + location.pathname).toBe('https://test.invalid/login')
        expect(location.searchParams.get('callbackUrl')).toBe(path)
      }
      for (const path of [...assets, '/bestappstore-icon.png', '/lumi-series', '/lumi-series/where-to-eat']) {
        expect(await invoke(path)).toBeUndefined()
      }

      process.env.PUBLIC_SHOWCASE_MODE = 'true'
      for (const path of restricted) {
        for (const method of ['GET', 'HEAD', 'POST']) {
          expect((await invoke(path, method))?.status).toBe(503)
        }
      }
      for (const path of [...assets, '/lumi-series', '/lumi-series/where-to-eat']) {
        for (const method of ['GET', 'HEAD']) {
          expect((await invoke(path, method))?.headers.get('x-middleware-next')).toBe('1')
        }
        expect((await invoke(path, 'POST'))?.status).toBe(503)
      }
    } finally {
      env.restore()
    }
  })

  it('keeps immutable caching for the public site icon', () => {
    const nextConfigSource = readProjectFile('next.config.ts')
    expect(nextConfigSource).toContain('source: "/bestappstore-icon.png"')
    expect(nextConfigSource).toContain('Cache-Control')
    expect(nextConfigSource).toContain('public, max-age=31536000, immutable')
  })
})
