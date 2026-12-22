import { startNewsletter, getNewsletter } from '@/lib/actions/newsletters'
import { readSenderSnapshot } from '@/lib/newsletter/settings'
import { dispatchNewsletters } from '@/lib/newsletter/send'
import { SETTING_KEYS as K } from '@/lib/validations/settings'

jest.mock('next/cache', () => ({ revalidatePath: jest.fn() }))
jest.mock('next/headers', () => ({ headers: async () => new Map() }))
jest.mock('@/lib/require-admin', () => ({ requireAdminAuth: async () => ({ role: 'ADMIN', id: 'local' }) }))
jest.mock('@/lib/app-url', () => ({ resolveAppUrl: async () => 'https://test.invalid', isInternalAppHost: () => false }))
jest.mock('@/lib/asset-url', () => ({ resolveAssetUrl: () => '' }))
jest.mock('@/lib/site-brand', () => ({ getDisplaySiteName: () => 'Demo' }))
jest.mock('@/lib/newsletter/audience', () => ({
  getAudienceUsers: async () => [], parseSegmentJson: jest.fn(), estimateAudience: async () => ({ sendable: 1 }),
}))
jest.mock('@/lib/newsletter/consent', () => ({
  hasDedicatedNewsletterSecret: () => true, createUnsubscribeToken: () => 'dummy',
  assertBestAppStoreEmailConsent: async () => ({ allowed: true }),
}))
jest.mock('@/lib/newsletter/unsubscribe-outbox', () => ({ processPendingUnsubscribeOutbox: jest.fn() }))
jest.mock('@/lib/newsletter/render', () => ({
  normalizeNewsletterContent: jest.fn(), renderCampaignHtml: () => '<body></body>',
  renderBodyText: () => 'demo', assertHtmlSize: () => ({ ok: true }),
}))
jest.mock('resend', () => ({ Resend: jest.fn() }))
jest.mock('nodemailer', () => ({ createTransport: jest.fn() }))
jest.mock('@/lib/prisma', () => ({
  prisma: {
    siteSetting: { findMany: jest.fn(), findUnique: jest.fn(), upsert: jest.fn() },
    newsletterCampaign: {
      findUnique: jest.fn(), findUniqueOrThrow: jest.fn(), findMany: jest.fn(),
      update: jest.fn(), updateMany: jest.fn(),
    },
    newsletterRecipient: {
      groupBy: jest.fn(), findFirst: jest.fn(), findMany: jest.fn(), updateMany: jest.fn(), count: jest.fn(),
    },
    adminLog: { create: jest.fn() }, newsletterAlert: { create: jest.fn() }, $transaction: jest.fn(),
  },
}))

const { prisma: db } = jest.requireMock('@/lib/prisma')
const { Resend } = jest.requireMock('resend')
const send = jest.fn()
const campaign = db.newsletterCampaign
const recipient = db.newsletterRecipient
const draft = { id: 'demo', status: 'DRAFT', type: 'GENERAL', createdBy: { role: 'ADMIN' } }
const scheduled = '2030-01-01T00:00:00Z'
const legacy = {
  emailProvider: 'resend', fromEmail: 'demo@test.invalid', senderName: 'Demo', appUrl: 'https://test.invalid',
  footerName: 'Demo', footerEmail: 'demo@test.invalid',
  transport: { provider: 'resend', apiKey: 'fake-retired' },
}

function configure(provider: string) {
  db.siteSetting.findMany.mockResolvedValue([{ key: K.EMAIL_PROVIDER, value: provider }])
}

beforeEach(() => {
  jest.clearAllMocks()
  configure('tosend')
  process.env.TOSEND_API_KEY = 'fake-tosend'
  process.env.ZSEND_API_KEY = 'fake-zsend'
  process.env.RESEND_API_KEY = 'fake-current'
  process.env.SMTP_HOST = 'smtp.test.invalid'
  process.env.SMTP_USER = 'fake-user'
  process.env.SMTP_PASS = 'fake-password'
  global.fetch = jest.fn()
  db.siteSetting.findUnique.mockResolvedValue(null)
  Resend.mockImplementation(() => ({ emails: { send } }))
  send.mockResolvedValue({ data: { id: 'demo' } })
  campaign.findUnique.mockResolvedValue(draft)
  campaign.findUniqueOrThrow.mockResolvedValue(draft)
  campaign.updateMany.mockResolvedValue({ count: 1 })
  recipient.groupBy.mockResolvedValue([])
  recipient.updateMany.mockResolvedValue({ count: 1 })
})

test.each(['resend', 'tosend', 'zsend', 'smtp'])('actual %s schedule serializes only allowed metadata', async provider => {
  configure(provider)
  expect(await startNewsletter('demo', scheduled)).toEqual({ success: true })
  const snapshot = campaign.updateMany.mock.calls[0][0].data.senderSnapshot
  expect(snapshot.emailProvider).toBe(provider)
  expect(snapshot.snapshotVersion).toBe(2)
  expect(Object.keys(snapshot).sort()).toEqual([
    'snapshotVersion', 'emailProvider', 'fromEmail', 'senderName', 'appUrl', 'siteName', 'siteLogo',
    'footerName', 'footerEmail', 'footerAddress', 'replyTo', 'ratePerMinute', 'capturedAt',
  ].sort())
  expect(JSON.stringify(snapshot)).not.toContain('fake-')
  expect(send).not.toHaveBeenCalled()
  expect(fetch).not.toHaveBeenCalled()
})

test('unknown selection never defaults to Resend', async () => {
  configure('invalid')
  expect((await startNewsletter('demo', scheduled)).success).toBe(false)
  expect(campaign.updateMany).not.toHaveBeenCalled()
})

test.each(['PAUSED', 'SCHEDULED'])('%s retains its provider despite a new default', async status => {
  campaign.findUnique.mockResolvedValue({ ...draft, status, senderSnapshot: legacy })
  expect((await getNewsletter('demo')).senderSnapshot).toBeNull()
  delete process.env.RESEND_API_KEY
  expect((await startNewsletter('demo', scheduled)).success).toBe(false)
  expect(campaign.updateMany).not.toHaveBeenCalled()
  process.env.RESEND_API_KEY = 'fake-rotated'
  expect((await startNewsletter('demo', scheduled)).success).toBe(true)
  expect(campaign.updateMany.mock.calls[0][0].data).not.toHaveProperty('senderSnapshot')
  expect(Resend).toHaveBeenLastCalledWith('fake-rotated')
})

test('legacy SMTP objects and unknown fields are discarded', () => {
  const safe = readSenderSnapshot({ ...legacy, emailProvider: 'smtp', extra: 'fake-extra',
    transport: { provider: 'smtp', config: { pass: 'fake-old' } } })
  expect(safe?.emailProvider).toBe('smtp')
  expect(JSON.stringify(safe)).not.toContain('fake-')
})

async function dispatch(senderSnapshot: unknown) {
  const row = { ...draft, senderSnapshot, ratePerMinute: 1200, status: 'SENDING' }
  campaign.findMany.mockResolvedValue([row])
  campaign.findUnique.mockResolvedValueOnce(row).mockResolvedValue(null)
  campaign.findUniqueOrThrow.mockResolvedValue(row)
  recipient.findFirst.mockResolvedValueOnce({ id: 'r' }).mockResolvedValue(null)
  recipient.findMany.mockResolvedValue([{ id: 'r', status: 'PROCESSING', toEmail: 'demo@test.invalid' }])
  await dispatchNewsletters({ windowMs: 1000 })
}

function expectPaused() {
  expect(recipient.updateMany).toHaveBeenCalledWith(expect.objectContaining({
    where: { id: { in: ['r'] }, status: 'PROCESSING' },
    data: expect.objectContaining({ status: 'PENDING' }),
  }))
  expect(campaign.update).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ status: 'PAUSED' }),
  }))
  expect(JSON.stringify(campaign.update.mock.calls)).not.toContain('failedCount')
}

test.each([null, {}, { ...legacy, emailProvider: 'smtp' }, { ...legacy, emailProvider: undefined },
  { ...legacy, transport: {} }, { ...legacy, snapshotVersion: 99 }])('invalid snapshot pauses before sending %#', async value => {
  await dispatch(value)
  expectPaused()
  expect(send).not.toHaveBeenCalled()
  expect(fetch).not.toHaveBeenCalled()
})

test('missing current key does not use embedded credentials or a different provider', async () => {
  delete process.env.RESEND_API_KEY
  await dispatch(legacy)
  expectPaused()
  expect(Resend).not.toHaveBeenCalled()
  expect(fetch).not.toHaveBeenCalled()
})

test('live batch ignores the retired key and sends once through the pinned provider', async () => {
  await dispatch(legacy)
  expect(Resend.mock.calls).toEqual([['fake-current']])
  expect(send).toHaveBeenCalledTimes(1)
  expect(fetch).not.toHaveBeenCalled()
  expect(recipient.updateMany).toHaveBeenCalledWith(expect.objectContaining({
    data: expect.objectContaining({ status: 'SENT' }),
  }))
})

test('auth failure pauses without persisting raw errors or retrying', async () => {
  send.mockRejectedValueOnce(new Error('401 private-test-detail'))
  await dispatch(legacy)
  expectPaused()
  expect(send).toHaveBeenCalledTimes(1)
  const writes = [recipient.updateMany, campaign.update, db.newsletterAlert.create].map(fn => fn.mock.calls)
  expect(JSON.stringify(writes)).not.toContain('private-test-detail')
  expect(JSON.stringify(writes)).toContain('NEWSLETTER_AUTH_FAILED')
})
