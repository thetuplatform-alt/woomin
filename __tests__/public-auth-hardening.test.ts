const mockHeaders = jest.fn()
const mockAfter = jest.fn()
const mockFind = jest.fn()
const mockCreate = jest.fn()
const mockIssue = jest.fn()
const mockLookup = jest.fn()
const mockConsume = jest.fn()
const mockUpdate = jest.fn()
const mockLog = jest.fn()
const mockReset = jest.fn()
const mockSetup = jest.fn()
const mockHash = jest.fn()
jest.mock('next/headers', () => ({ headers: mockHeaders }))
jest.mock('next/server', () => ({ ...jest.requireActual('next/server'), after: mockAfter }))
jest.mock('@/lib/auth', () => ({ signIn: jest.fn() }))
jest.mock('next-auth', () => ({ AuthError: class extends Error {} }))
jest.mock('bcryptjs', () => ({ __esModule: true, default: { hash: mockHash } }))
jest.mock('@/lib/posthog-server', () => ({ getPostHogClient: async () => null }))
jest.mock('@/lib/email', () => ({ sendPasswordReset: mockReset, sendPasswordSetup: mockSetup }))
jest.mock('@/lib/prisma', () => ({
  prisma: {
    user: { findUnique: mockFind, create: mockCreate },
    emailDeliveryLog: { create: mockLog, update: jest.fn() },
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
  mockReset.mockResolvedValue({ success: true })
  mockSetup.mockResolvedValue({ success: true })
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
