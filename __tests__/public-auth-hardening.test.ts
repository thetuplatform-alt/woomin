const mockHeaders = jest.fn()
const mockAfter = jest.fn()
const mockFind = jest.fn()
const mockCreate = jest.fn()
const mockIssue = jest.fn()
const mockLookup = jest.fn()
const mockConsume = jest.fn()
const mockUpdate = jest.fn()
const mockLog = jest.fn()
const mockMark = jest.fn()
const mockSettings = jest.fn()
const mockStored = jest.fn()
const mockSend = jest.fn()
const mockSmtp = jest.fn()
jest.mock('resend', () => ({ Resend: jest.fn(() => ({ emails: { send: mockSend } })) }))
jest.mock('nodemailer', () => ({ createTransport: mockSmtp }))
const mockReset = jest.fn()
const mockSetup = jest.fn()
const mockHash = jest.fn()
jest.mock('next/headers', () => ({ headers: mockHeaders }))
jest.mock('next/server', () => ({ ...jest.requireActual('next/server'), after: mockAfter }))
jest.mock('@/lib/auth', () => ({ signIn: jest.fn() }))
jest.mock('next-auth', () => ({ AuthError: class extends Error {} }))
jest.mock('bcryptjs', () => ({ __esModule: true, default: { hash: mockHash } }))
jest.mock('@/lib/posthog-server', () => ({ getPostHogClient: async () => null }))
jest.mock('@/lib/email', () => ({
  async preparePasswordRecoveryMail() {
    const actual = await jest.requireActual('@/lib/email').preparePasswordRecoveryMail()
    return {
      sendPasswordReset: mockReset.mockImplementation(actual.sendPasswordReset),
      sendPasswordSetup: mockSetup.mockImplementation(actual.sendPasswordSetup),
    }
  },
}))
jest.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: mockFind, create: mockCreate },
    emailDeliveryLog: { create: mockLog, update: mockMark },
    siteSetting: { findUnique: mockSettings, count: mockStored },
    passwordResetToken: { findUnique: mockLookup },
    $transaction: async (fn: (tx: unknown) => Promise<unknown>) => fn({
      passwordResetToken: { create: mockIssue, updateMany: mockConsume },
      user: { findUnique: mockFind, update: mockUpdate },
    }),
  },
}))

import { NextRequest } from 'next/server'
import { POST } from '@/app/api/auth/reset-password/route'
import { registerUser, requestPasswordReset } from '@/lib/actions/auth'
import { buildPasswordResetUrl } from '@/lib/password-reset'

const member = { id: 'fixture', email: 'member@example.test', password: 'fixture', isGuest: false, accounts: [] }
let ip: string
let seq = 0
const origin = 'https://bestappstore.co.uk'
const env = process.env
beforeEach(() => {
  jest.useFakeTimers({ now: Date.UTC(2026, 0, 1) + ++seq * 3600000 })
  process.env = { ...env, NODE_ENV: 'production', APP_URL: origin }
  ip = '192.0.2.1'
  mockHeaders.mockImplementation(async () => new Headers({
    'x-forwarded-for': ip, 'x-forwarded-host': 'untrusted.invalid',
    'x-forwarded-proto': 'http', host: 'untrusted.invalid',
  }))
  mockFind.mockResolvedValue(member)
  mockHash.mockResolvedValue('fixture-hash')
  mockCreate.mockResolvedValue(member)
  mockConsume.mockResolvedValue({ count: 1 })
  mockLog.mockResolvedValue({ id: 'fixture-log' })
  process.env.RESEND_API_KEY = 'fixture-only'
  Object.assign(process.env, {
    SMTP_HOST: 'smtp.invalid', SMTP_USER: 'fixture', SMTP_PASS: 'fixture',
    SMTP_PORT: '465', ZSEND_API_KEY: 'fixture', TOSEND_API_KEY: 'fixture',
  })
  jest.spyOn(global, 'fetch').mockRejectedValue(new Error('unexpected request'))
  mockStored.mockResolvedValue(0)
  mockSettings.mockImplementation(async ({ where: { key } }) => {
    if (key === 'email_provider') return { value: 'resend' }
    if (key === 'email_from') return { value: 'sender@example.invalid' }
    return null
  })
  mockSend.mockResolvedValue({ data: { id: 'fixture-id' }, error: null })
  mockLookup.mockResolvedValue({ id: 'test', userId: member.id, usedAt: null, expiresAt: new Date(0) })
})
afterEach(() => { process.env = env; jest.useRealTimers(); jest.restoreAllMocks() })

function form(email = member.email) {
  const f = new FormData()
  for (const [k, v] of Object.entries({ email, name: 'Fixture', password: 'test-only', confirmPassword: 'test-only' })) f.set(k, v)
  return f
}

async function request(email = member.email) {
  const n = mockAfter.mock.calls.length
  const result = await requestPasswordReset(undefined, form(email))
  for (const [fn] of mockAfter.mock.calls.slice(n)) await fn()
  return result
}

function submit() {
  return POST(new NextRequest('https://test.invalid/api/auth/reset-password', {
    method: 'POST', headers: { 'x-forwarded-for': ip },
    body: JSON.stringify({ token: 'fixture', password: 'test-only' }),
  }))
}

test('production ignores request origin and encodes the token', async () => {
  expect(await buildPasswordResetUrl('a&b')).toBe(origin + '/reset-password?token=a%26b')
})

test.each(['', 'http://bestappstore.co.uk', origin + '.invalid', origin + '/other', 'https://user@bestappstore.co.uk'])('invalid base stops before issuing: %s', async url => {
  process.env.APP_URL = url
  jest.spyOn(console, 'error').mockImplementation(() => {})
  expect(await request()).toEqual({ success: true })
  expect(mockIssue).not.toHaveBeenCalled()
  expect(mockReset).not.toHaveBeenCalled()
})

test('unknown address and mail failure have identical neutral responses', async () => {
  jest.spyOn(console, 'error').mockImplementation(() => {})
  mockFind.mockResolvedValueOnce(null)
  const unknown = await request('unknown@example.test')
  expect(unknown).toEqual({ success: true })
  expect(mockCreate).not.toHaveBeenCalled()
  expect(mockLog).not.toHaveBeenCalled()
  expect(mockIssue).not.toHaveBeenCalled()
  expect(mockReset).not.toHaveBeenCalled()
  expect(mockSetup).not.toHaveBeenCalled()
  mockReset.mockResolvedValueOnce({ success: false, error: 'fixture' })
  expect(await request()).toEqual(unknown)
  expect(mockReset).toHaveBeenCalledTimes(1)
})

test('account lookup and SMTP do not determine the public response time', async () => {
  expect(await requestPasswordReset(undefined, form())).toEqual({ success: true })
  expect(mockAfter).toHaveBeenCalledTimes(1)
  expect(mockFind).not.toHaveBeenCalled()
})

test.each(['USER', 'ADMIN', 'guest', 'oauth'])('retains recovery for %s', async role => {
  const setup = role === 'guest' || role === 'oauth'
  mockFind.mockResolvedValue({ ...member, role, password: setup ? null : 'fixture', isGuest: role === 'guest', accounts: role === 'oauth' ? [{ provider: 'google' }] : [] })
  expect(await request()).toEqual({ success: true })
  expect(mockIssue).toHaveBeenCalledTimes(1)
  expect(mockIssue.mock.calls[0][0].data.expiresAt.getTime()).toBe(Date.now() + 3600000)
  expect(mockReset).toHaveBeenCalledTimes(setup ? 0 : 1)
  expect(mockSetup).toHaveBeenCalledTimes(setup ? 1 : 0)
  expect((setup ? mockSetup : mockReset).mock.calls[0][1]).toMatch(/^https:\/\/bestappstore\.co\.uk\/reset-password\?token=[a-f0-9]{64}$/)
})

test.each(['missing', 'smtp', 'conflict', 'read', 'blank', 'absent', 'stored', 'endpoint', 'sender', 'setup', 'expired'])(
  'preflight blocks %s before invalidation or issuance', async scenario => {
    jest.spyOn(console, 'error').mockImplementation(() => {})
    if (scenario === 'missing') mockSettings.mockResolvedValueOnce(null)
    if (scenario === 'smtp') mockSettings.mockResolvedValueOnce({ value: 'smtp' })
    if (scenario === 'conflict') process.env.EMAIL_PROVIDER = 'tosend'
    if (scenario === 'read') mockSettings.mockRejectedValueOnce(new Error('fixture'))
    if (scenario === 'stored') mockStored.mockResolvedValueOnce(1)
    if (scenario === 'endpoint') process.env.RESEND_BASE_URL = 'https://other.invalid'
    if (scenario === 'sender') mockSettings.mockResolvedValueOnce({ value: 'resend' }).mockResolvedValueOnce({ value: '' })
    if (scenario === 'setup') mockFind.mockResolvedValueOnce({ ...member, password: null, isGuest: true })
    if (scenario === 'blank') process.env.RESEND_API_KEY = '   '
    if (['absent', 'setup', 'expired'].includes(scenario)) delete process.env.RESEND_API_KEY
    if (scenario === 'expired') {
      expect((await submit()).status).toBe(400)
      expect(mockSettings).toHaveBeenCalled()
    } else expect(await request()).toEqual({ success: true })
    expect(mockConsume).not.toHaveBeenCalled()
    expect(mockIssue).not.toHaveBeenCalled()
    expect(mockLog).not.toHaveBeenCalled()
    expect(mockSend).not.toHaveBeenCalled()
    expect(mockSmtp).not.toHaveBeenCalled()
    expect(global.fetch).not.toHaveBeenCalled()
  }
)

test.each(['reset', 'setup', 'expired'])('one prepared client sends once for %s', async scenario => {
  if (scenario === 'setup') mockFind.mockResolvedValueOnce({ ...member, password: null, isGuest: true })
  if (scenario === 'expired') await submit()
  else await request()
  const client = jest.requireMock('resend').Resend
  expect(client).toHaveBeenCalledTimes(1)
  expect(client.mock.invocationCallOrder[0]).toBeLessThan(mockConsume.mock.invocationCallOrder[0])
  expect(mockSend).toHaveBeenCalledTimes(1)
  expect(mockMark.mock.calls[0][0].data.status).toBe('SENT')
  expect(mockSmtp).not.toHaveBeenCalled()
  expect(global.fetch).not.toHaveBeenCalled()
})

test.each(['rejected', 'timeout', 'server', 'missing-id'])('no retry or sensitive logging on %s', async scenario => {
  const log = jest.spyOn(console, 'error').mockImplementation(() => {})
  const sensitive = 'fixture-private-error'
  if (scenario === 'timeout') mockSend.mockRejectedValueOnce(new Error(sensitive))
  else if (scenario === 'missing-id') mockSend.mockResolvedValueOnce({ data: {}, error: null })
  else mockSend.mockResolvedValueOnce({ error: { statusCode: scenario === 'rejected' ? 403 : 503, message: sensitive } })
  expect(await request()).toEqual({ success: true })
  expect(mockConsume).toHaveBeenCalledTimes(1)
  expect(mockIssue).toHaveBeenCalledTimes(1)
  expect(mockSend).toHaveBeenCalledTimes(1)
  expect(mockSmtp).not.toHaveBeenCalled()
  expect(global.fetch).not.toHaveBeenCalled()
  expect(mockMark.mock.calls[0][0].data).toEqual(scenario === 'rejected'
    ? { status: 'FAILED', errorMessage: 'RESEND_REJECTED' }
    : { status: 'PENDING', errorMessage: 'DELIVERY_UNKNOWN' })
  expect(log.mock.calls).toEqual([['[Password Reset] DELIVERY_FAILED']])
})

test('registration stops before lookup and bcrypt on attempt six', async () => {
  mockFind.mockResolvedValue(null)
  for (let i = 0; i < 5; i++) expect(await registerUser(undefined, form())).toEqual({ success: true })
  expect((await registerUser(undefined, form())).error).toBeTruthy()
  expect(mockFind).toHaveBeenCalledTimes(5)
  expect(mockHash).toHaveBeenCalledTimes(5)
  expect(mockCreate).toHaveBeenCalledTimes(5)
  jest.advanceTimersByTime(900000)
  expect(await registerUser(undefined, form())).toEqual({ success: true })
})

test('expired resend shares the normalized address cooldown and rolling quota across IPs', async () => {
  await request(' MEMBER@EXAMPLE.TEST ')
  ip = '192.0.2.2'
  jest.advanceTimersByTime(59999)
  expect((await submit()).status).toBe(400)
  expect(mockIssue).toHaveBeenCalledTimes(1)
  jest.advanceTimersByTime(1)
  await submit()
  expect(mockIssue).toHaveBeenCalledTimes(2)
  jest.advanceTimersByTime(60000)
  await request()
  jest.advanceTimersByTime(60000)
  await submit()
  expect(mockIssue).toHaveBeenCalledTimes(3)
  jest.advanceTimersByTime(720000)
  await request()
  expect(mockIssue).toHaveBeenCalledTimes(4)
})

test('IP limit covers both entry points even with different email addresses', async () => {
  for (let i = 0; i < 10; i++) await request(i + '@example.test')
  await submit()
  await request('eleven@example.test')
  expect(mockIssue).toHaveBeenCalledTimes(10)
})

test('used links cannot send mail or update accounts', async () => {
  mockLookup.mockResolvedValueOnce({ usedAt: new Date() })
  expect((await submit()).status).toBe(400)
  expect(mockIssue).not.toHaveBeenCalled()
  expect(mockUpdate).not.toHaveBeenCalled()
})

test('valid reset still consumes token, clears lock and activates a real guest', async () => {
  mockLookup.mockResolvedValueOnce({ id: 'test', userId: member.id, usedAt: null, expiresAt: new Date(Date.now() + 60000) })
  mockFind.mockResolvedValueOnce({ isGuest: true })
  expect((await submit()).status).toBe(200)
  expect(mockConsume).toHaveBeenCalledTimes(2)
  expect(mockUpdate.mock.calls[0][0].data).toMatchObject({ isGuest: false, failedLoginCount: 0, lockedUntil: null })
})
