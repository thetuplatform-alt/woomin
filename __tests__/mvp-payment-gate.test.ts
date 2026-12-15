import fs from 'node:fs'
import path from 'node:path'
import {
  isMvpBffRuntimeAllowed,
  isMvpLumiExternalWebAppAllowed,
  isMvpMutationAllowed,
  MVP_ALLOWED_BFF_RUNTIME_IDS,
  MVP_ALLOWED_LUMI_EXTERNAL_WEB_APP_SLUGS,
} from '@/lib/mvp-server-policy'

const root = process.cwd()

function readProjectFile(filePath: string) {
  return fs.readFileSync(path.join(root, filePath), 'utf8')
}

describe('BestAppStore MVP payment gate', () => {
  it('keeps all mutations and unfinished BFF runtimes fail-closed', () => {
    expect(MVP_ALLOWED_BFF_RUNTIME_IDS).toEqual([])
    expect(MVP_ALLOWED_LUMI_EXTERNAL_WEB_APP_SLUGS).toEqual([])
    expect(isMvpBffRuntimeAllowed('lumi-kids-contact-book-v17')).toBe(false)
    expect(isMvpLumiExternalWebAppAllowed('today-where-to-go', 'EXTERNAL_WEB_APP')).toBe(false)
    expect(isMvpLumiExternalWebAppAllowed('line-sticker-planner', 'SKILL_RUNTIME')).toBe(false)
    expect(isMvpMutationAllowed('payment-create')).toBe(false)
    expect(isMvpMutationAllowed('payuni-reauth')).toBe(false)
  })

  it.each([
    ['app/api/payment/create/route.ts', 'payment-create', 'request.json()', 'export async function POST'],
    [
      'lib/actions/subscriptions-admin.ts',
      'payuni-reauth',
      'requireOnlyAdminAuth()',
      'export async function reauthSubscription',
    ],
  ])('gates %s before request, auth, database, or provider work', (filePath, operation, boundary, scopeStart) => {
    const fullSource = readProjectFile(filePath)
    const source = fullSource.slice(fullSource.indexOf(scopeStart))
    const gateIndex = source.indexOf(`isMvpMutationAllowed('${operation}')`)
    expect(gateIndex).toBeGreaterThan(-1)
    expect(gateIndex).toBeLessThan(source.indexOf(boundary))
  })

  it.each([
    ['app/api/payment/notify/route.ts', 'verifyAndDecrypt'],
    ['app/api/payment/return/route.ts', 'verifyAndDecrypt'],
    ['app/api/payment/period-notify/route.ts', 'verifyAndDecrypt'],
    ['app/api/payment/period-return/route.ts', 'verifyAndDecrypt'],
  ])('preserves verified historical callback handling in %s', (filePath, verification) => {
    const source = readProjectFile(filePath)
    expect(source).toContain(verification)
    expect(source).not.toContain("isMvpMutationAllowed('")
  })

  it('keeps PAYUNi period return identity checks and conditional binding', () => {
    const source = readProjectFile('app/api/payment/period-return/route.ts')
    expect(source).toContain("subscription.gateway !== 'payuni'")
    expect(source).toContain('merchantId !== gateway.getMerchantId()')
    expect(source).toContain('gatewaySubscriptionId: null')
    expect(source).toContain('gatewaySubscriptionId: periodTradeNo')
  })
})
