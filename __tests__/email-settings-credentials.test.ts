import { buildEmailSettingsUpdate, SETTING_KEYS as K } from '@/lib/validations/settings'
import { updateEmailSettings } from '@/lib/actions/settings'
import { requireOnlyAdminAuth } from '@/lib/require-admin'
import { prisma } from '@/lib/prisma'
import { clearTransportCache } from '@/lib/email-transport'
import { revalidatePath } from 'next/cache'
import { readFileSync } from 'node:fs'

jest.mock('@/lib/require-admin', () => ({ requireOnlyAdminAuth: jest.fn() }))
jest.mock('@/lib/prisma', () => ({
  prisma: {
    siteSetting: { upsert: jest.fn(input => input) },
    adminLog: { create: jest.fn(data => ({ audit: data })) },
    $transaction: jest.fn(async (operations: Array<{ create?: { key: string; value: string }; audit?: unknown }>) => {
      const pending = new Map(mockStore)
      for (const op of operations) {
        if (op.create) pending.set(op.create.key, op.create.value)
        if (op.audit && mockAuditFailure) throw new Error('private-db-detail')
      }
      mockStore = pending
    }),
  },
}))
jest.mock('@/lib/email-transport', () => ({ clearTransportCache: jest.fn() }))
jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))
jest.mock('@/lib/bunny', () => ({}))
jest.mock('@/lib/bunny-stream-config', () => ({}))
jest.mock('@/lib/cloudflare-stream-config', () => ({}))
jest.mock('@/lib/app-url', () => ({}))
jest.mock('@/lib/site-brand', () => ({}))

const original = {
  emailProvider: 'smtp' as const,
  emailSenderName: 'Local',
  smtpPass: '••••1234',
  smtpHost: 'smtp.test.invalid',
  smtpSecure: true,
  resendApiKey: 'demo...1234',
  newsletterSenderName: 'Unchanged',
  newsletterRatePerMinute: '60',
}
const written = () => jest.mocked(prisma.siteSetting.upsert).mock.calls.map(([input]) => input.create)

let mockStore: Map<string, string>
let mockAuditFailure: boolean

beforeEach(() => {
  mockStore = new Map([[K.SMTP_PASS, 'previous-demo'], [K.RESEND_API_KEY, 'previous-demo']])
  mockAuditFailure = false
  jest.mocked(requireOnlyAdminAuth).mockResolvedValue({ id: 'local' } as Awaited<ReturnType<typeof requireOnlyAdminAuth>>)
})

test('masked credentials are never form defaults or the new baseline after save', () => {
  const source = readFileSync('components/admin/settings/email-settings-form.tsx', 'utf8')
  expect(source).toContain("const emptyCredentials = { smtpPass: '', resendApiKey: '', tosendApiKey: '', zsendApiKey: '' }")
  expect(source).toContain('buildEmailSettingsUpdate(data, dirtyFields)')
  expect(source).toContain('settingsForm.reset({ ...defaultValues, ...update.changes, ...emptyCredentials })')
  expect(source).not.toMatch(/(?:smtpPass|\w+ApiKey):\s*(?:smtp\.passHint|\w+Hint)/)
})

test('only an administrator may change settings', async () => {
  jest.mocked(requireOnlyAdminAuth).mockRejectedValueOnce(new Error('denied'))
  const result = await updateEmailSettings(buildEmailSettingsUpdate(original, { smtpSecure: true }))
  expect(result.success).toBe(false)
  expect(written()).toEqual([])
})

test('unchanged form does not upsert credentials, newsletter or any default', async () => {
  expect(await updateEmailSettings(buildEmailSettingsUpdate(original, {}))).toEqual({ success: true, status: 'SAVED' })
  expect(written()).toEqual([])
  expect(prisma.$transaction).not.toHaveBeenCalled()
})

test.each(['smtp', 'resend', 'tosend', 'zsend'] as const)('switch to %s writes only provider', async provider => {
  const update = buildEmailSettingsUpdate({ ...original, emailProvider: provider }, { emailProvider: true })
  expect(update).toEqual({ provider, changes: { emailProvider: provider }, replaceCredential: false })
  expect((await updateEmailSettings(update)).success).toBe(true)
  expect(written()).toEqual([{ key: K.EMAIL_PROVIDER, value: provider }])
})

test('switching away omits unsaved inactive provider settings', async () => {
  const update = buildEmailSettingsUpdate({ ...original, emailProvider: 'resend', smtpPass: 'fake-only' },
    { emailProvider: true, smtpPass: true, smtpHost: true, smtpSecure: true })
  await updateEmailSettings(update)
  expect(written()).toEqual([{ key: K.EMAIL_PROVIDER, value: 'resend' }])
})

describe.each([
  ['smtp', 'smtpPass', K.SMTP_PASS],
  ['resend', 'resendApiKey', K.RESEND_API_KEY],
  ['tosend', 'tosendApiKey', K.TOSEND_API_KEY],
  ['zsend', 'zsendApiKey', K.ZSEND_API_KEY],
] as const)('%s credential', (provider, field, key) => {
  test.each(['', '   '])('blank entry preserves credential (%j)', async value => {
    const update = buildEmailSettingsUpdate({ ...original, emailProvider: provider, [field]: value }, { [field]: true })
    expect(update.replaceCredential).toBe(false)
    expect((await updateEmailSettings(update)).success).toBe(true)
    expect(written()).toEqual([])
  })

  test.each(['••••1234', 'demo...1234', 'demo…1234', '********', '  '])('rejects placeholder %j even with explicit intent', async value => {
    const result = await updateEmailSettings({ provider, replaceCredential: true, changes: { [field]: value, emailProvider: provider } })
    expect(result.success).toBe(false)
    expect(written()).toEqual([])
  })

  test('requires explicit replacement and updates only the chosen credential without logging it', async () => {
    const value = 'local-fake-only-42!'
    const update = buildEmailSettingsUpdate({ ...original, emailProvider: provider, [field]: value }, { [field]: true })
    expect((await updateEmailSettings({ ...update, replaceCredential: false })).success).toBe(false)
    expect(written()).toEqual([])
    expect((await updateEmailSettings(update)).success).toBe(true)
    expect(written().map(item => item.key)).toEqual([key])
    expect(mockStore.get(key)).toBeTruthy()
    expect(mockStore.get(key)).not.toBe('previous-demo')
    expect(jest.mocked(prisma.adminLog.create).mock.calls[0][0].data.details)
      .toEqual({ action: 'update_email_settings', changedKeys: [key] })
    expect(prisma.adminLog.create).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(jest.mocked(prisma.adminLog.create).mock.calls)).not.toContain(value)
    expect(clearTransportCache).toHaveBeenCalledTimes(1)
  })
})

test('rejects cross-provider writes and a mismatched provider', async () => {
  for (const changes of [{ smtpPass: 'fake' }, { smtpHost: '' }, { emailProvider: 'smtp' as const }]) {
    expect((await updateEmailSettings({ provider: 'resend', changes, replaceCredential: false })).success).toBe(false)
  }
  expect(written()).toEqual([])
})

test('explicit boolean false and newsletter edits remain possible without other writes', async () => {
  await updateEmailSettings(buildEmailSettingsUpdate({ ...original, smtpSecure: false, newsletterFooterAddress: '' },
    { smtpSecure: true, newsletterFooterAddress: true }))
  expect(written()).toEqual([{ key: K.SMTP_SECURE, value: 'false' }, { key: K.NEWSLETTER_FOOTER_ADDRESS, value: '' }])
})

test('provider and credential share one transaction and failures are sanitized', async () => {
  mockAuditFailure = true
  const result = await updateEmailSettings({ provider: 'resend', replaceCredential: true,
    changes: { emailProvider: 'resend', resendApiKey: 'local-only' } })
  expect(result.success).toBe(false)
  expect(JSON.stringify(result)).not.toContain('private-db-detail')
  expect(prisma.$transaction).toHaveBeenCalledTimes(1)
  expect(jest.mocked(prisma.$transaction).mock.calls[0][0]).toHaveLength(3)
  expect(result.status).toBe('SAVE_FAILED')
  expect(mockStore.has(K.EMAIL_PROVIDER)).toBe(false)
  expect(mockStore.get(K.RESEND_API_KEY)).toBe('previous-demo')
  expect(clearTransportCache).not.toHaveBeenCalled()
})

test.each(['transport', 'page'])('committed settings survive %s refresh failure', async cache => {
  const fail = () => { throw new Error('private-cache-detail') }
  if (cache === 'transport') jest.mocked(clearTransportCache).mockImplementationOnce(fail)
  else jest.mocked(revalidatePath).mockImplementationOnce(fail)
  const result = await updateEmailSettings({ provider: 'smtp', replaceCredential: false, changes: { smtpSecure: false } })
  expect(result).toEqual({ success: true, status: 'SAVED_WITH_CACHE_WARNING' })
  expect(mockStore.get(K.SMTP_SECURE)).toBe('false')
  expect(prisma.$transaction).toHaveBeenCalledTimes(1)
  expect(revalidatePath).toHaveBeenCalledTimes(1)
})
