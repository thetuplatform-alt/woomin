import fs from 'node:fs'
import path from 'node:path'

const root = process.cwd()

function readProjectFile(filePath: string) {
  return fs.readFileSync(path.join(root, filePath), 'utf8')
}

describe('public showcase source contract', () => {
  it('applies the showcase policy before the legacy auth middleware', () => {
    const middleware = readProjectFile('middleware.ts')

    expect(middleware).toContain('if (isPublicShowcaseModeEnabled())')
    expect(middleware.indexOf('if (isPublicShowcaseModeEnabled())')).toBeLessThan(
      middleware.indexOf('return authenticatedMiddleware(request, event)')
    )
    expect(middleware).toContain("'/((?!_next/static|_next/image|favicon.ico).*)'")
    expect(middleware).not.toContain('(?!api|')
  })

  it('keeps new payment creation and unfinished runtimes fail-closed', () => {
    const paymentCreate = readProjectFile('app/api/payment/create/route.ts')
    const mvpPolicy = readProjectFile('lib/mvp-server-policy.ts')

    expect(paymentCreate.indexOf("isMvpMutationAllowed('payment-create')")).toBeLessThan(
      paymentCreate.indexOf('request.json()')
    )
    expect(mvpPolicy).toContain('export const MVP_ALLOWED_BFF_RUNTIME_IDS = [] as const')
    expect(mvpPolicy).toContain('export function isMvpExternalLaunchAllowed(): boolean')
    expect(mvpPolicy).toContain('return false')
  })

  it('does not weaken historical PAYUNi callback verification or idempotency', () => {
    for (const file of [
      'app/api/payment/notify/route.ts',
      'app/api/payment/return/route.ts',
      'app/api/payment/period-notify/route.ts',
      'app/api/payment/period-return/route.ts',
    ]) {
      expect(readProjectFile(file)).toContain('verifyAndDecrypt')
    }

    const notify = readProjectFile('app/api/payment/notify/route.ts')
    const settlement = readProjectFile('lib/payment/existing-settlement.ts')
    const periodNotify = readProjectFile('app/api/payment/period-notify/route.ts')
    const periodReturn = readProjectFile('app/api/payment/period-return/route.ts')

    expect(notify).toContain('validateExistingPayuniSettlement')
    expect(notify).toContain("order.status !== 'PENDING'")
    expect(settlement).toContain("order.paymentGateway !== null")
    expect(settlement).toContain("receivedAmount !== order.amount")
    expect(periodNotify).toContain('merchantId !== gateway.getMerchantId()')
    expect(periodNotify).toContain('Invalid authorized amount')
    expect(periodReturn).toContain('merchantId !== gateway.getMerchantId()')
  })

  it('keeps Lumi presentation public while separating launch authorization', () => {
    const home = readProjectFile('app/(home)/page.tsx')
    const help = readProjectFile('app/(home)/help/page.tsx')
    const lumi = readProjectFile('app/lumi-series/page.tsx')
    const detail = readProjectFile('app/lumi-series/[slug]/page.tsx')
    const presentation = readProjectFile('app/lumi-series/product-presentation.tsx')
    const legalLayout = readProjectFile('components/main/legal/legal-page-layout.tsx')

    expect(home).toContain('showcaseMode ? null : await auth()')
    expect(home).toContain('!showcaseMode && <BestAppStoreMemberMenu')
    expect(help).toContain('!showcaseMode && <section')
    expect(lumi).toContain('const session = showcaseMode ? null : await auth()')
    expect(lumi).not.toContain('requireSeriesEntitlement')
    expect(detail).not.toContain('requireSeriesEntitlement')
    expect(detail).toContain('disabled={showcaseMode || !product.launchAvailable}')
    expect(presentation).toContain('第一階段僅供瀏覽')
    expect(legalLayout).toContain('!showcaseMode && <Link')
  })

  it('enforces the empty phase-one launch allowlist on the server', () => {
    const launchRoute = readProjectFile('app/lumi-series/launch/[slug]/route.ts')
    const mvpPolicy = readProjectFile('lib/mvp-server-policy.ts')
    const lumiTools = readProjectFile('lib/lumi-tools.ts')

    expect(mvpPolicy).toContain(
      'export const MVP_ALLOWED_LUMI_EXTERNAL_WEB_APP_SLUGS = [] as const'
    )
    expect(launchRoute).toContain('isMvpLumiExternalWebAppAllowed(slug, tool.runtimeType)')
    expect(launchRoute.indexOf('isMvpLumiExternalWebAppAllowed')).toBeLessThan(
      launchRoute.indexOf('const session = await auth()')
    )
    expect(launchRoute).toContain('hasActiveEntitlement(session.user.id, requiredEntitlement)')
    expect(launchRoute).toContain("url.protocol !== 'https:'")
    expect(lumiTools).toContain(
      'launchAvailable: isMvpLumiExternalWebAppAllowed(tool.slug, tool.runtimeType)'
    )
  })
})
