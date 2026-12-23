import { randomBytes, createHash } from 'crypto'
import { prisma } from '@/lib/prisma'
import type { RecoveryDelivery } from '@/lib/email-transport'
import { preparePasswordRecoveryMail } from '@/lib/email'
import { resolveAppUrl } from '@/lib/app-url'

const RESET_TOKEN_HOURS = 1

const OAUTH_PROVIDER_DISPLAY_NAMES: Record<string, string> = {
  google: 'Google',
  apple: 'Apple',
}

function formatOAuthProviderNames(providers: string[]): string {
  const names = providers.map((p) => OAUTH_PROVIDER_DISPLAY_NAMES[p] || p)
  return Array.from(new Set(names)).join('、') || '社群帳號'
}

const RESET_TARGET_SELECT = {
  id: true,
  email: true,
  name: true,
  password: true,
  isGuest: true,
  accounts: { select: { provider: true } },
} as const

/**
 * 記錄一次密碼相關信件的寄送嘗試（PENDING），供後續依 EmailDeliveryLog 查詢實際失敗率。
 * 寫入失敗不應中斷實際寄信流程，僅記錄錯誤。
 */
async function logEmailDeliveryAttempt(params: {
  type: 'PASSWORD_RESET' | 'PASSWORD_SETUP'
  userId: string
  toEmail: string
  subject: string
}): Promise<string | null> {
  try {
    const log = await prisma.emailDeliveryLog.create({
      data: {
        type: params.type,
        status: 'PENDING',
        userId: params.userId,
        toEmail: params.toEmail,
        subject: params.subject,
      },
      select: { id: true },
    })
    return log.id
  } catch {
    console.error('[Password Reset] LOG_CREATE_FAILED')
    return null
  }
}

async function markEmailDeliveryResult(
  logId: string | null,
  result: RecoveryDelivery
): Promise<void> {
  if (!logId) return
  try {
    await prisma.emailDeliveryLog.update({
      where: { id: logId },
      data: result.success
        ? { status: 'SENT', providerMessageId: result.messageId || null, sentAt: new Date() }
        : { status: result.error === 'RESEND_REJECTED' ? 'FAILED' : 'PENDING', errorMessage: result.error },
    })
  } catch {
    console.error('[Password Reset] LOG_UPDATE_FAILED')
  }
}

export function hashPasswordResetToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

async function resetOrigin(): Promise<string> {
  if (process.env.NODE_ENV !== 'production') return resolveAppUrl()
  const trusted = 'https://bestappstore.co.uk'
  const configured = process.env.APP_URL
  if (configured !== trusted && configured !== trusted + '/') {
    throw new Error('INVALID_PASSWORD_RESET_ORIGIN')
  }
  return trusted
}

export async function buildPasswordResetUrl(token: string): Promise<string> {
  return formatResetUrl(await resetOrigin(), token)
}

function formatResetUrl(baseUrl: string, token: string): string {
  return `${baseUrl}/reset-password?token=${encodeURIComponent(token)}`
}

export async function issuePasswordResetToken(
  userId: string,
  ttlHours: number = RESET_TOKEN_HOURS
): Promise<{
  token: string
  expiresAt: Date
}> {
  const token = randomBytes(32).toString('hex')
  const tokenHash = hashPasswordResetToken(token)
  const now = new Date()
  const expiresAt = new Date(now.getTime() + ttlHours * 60 * 60 * 1000)

  await prisma.$transaction(async (tx) => {
    // 發送新重設信前，先讓同使用者既有未使用 token 失效
    await tx.passwordResetToken.updateMany({
      where: {
        userId,
        usedAt: null,
      },
      data: {
        usedAt: now,
      },
    })

    await tx.passwordResetToken.create({
      data: {
        userId,
        tokenHash,
        expiresAt,
      },
    })
  })

  return { token, expiresAt }
}

// 只復原既有帳號。查無帳號時不建立 Guest，也不產生寄信或 Token 紀錄。
export async function sendPasswordResetEmail(email: string): Promise<{ success: boolean; error?: string }> {
  try {
    return await deliverRecoveryMail(email)
  } catch {
    return { success: false, error: 'RECOVERY_MAIL_UNAVAILABLE' }
  }
}

async function deliverRecoveryMail(email: string): Promise<{ success: boolean; error?: string }> {
  const user = await prisma.user.findUnique({
    where: { email: email.trim().toLowerCase() },
    select: RESET_TARGET_SELECT,
  })
  if (!user) return { success: true }

  // 設定異常時不得先作廢舊連結。
  const origin = await resetOrigin()
  const { sendPasswordReset, sendPasswordSetup } = await preparePasswordRecoveryMail()
  const { token } = await issuePasswordResetToken(user.id)
  const resetUrl = formatResetUrl(origin, token)

  const hasPassword = !!user.password
  const isOAuthOnly = !hasPassword && !user.isGuest && user.accounts.length > 0

  const logId = await logEmailDeliveryAttempt({
    type: hasPassword ? 'PASSWORD_RESET' : 'PASSWORD_SETUP',
    userId: user.id,
    toEmail: user.email,
    subject: hasPassword ? '密碼重設請求' : '設定你的登入密碼',
  })

  const result = hasPassword
    ? await sendPasswordReset(user.email, resetUrl, user.name || undefined)
    : await sendPasswordSetup(
        user.email,
        resetUrl,
        user.name || undefined,
        isOAuthOnly ? formatOAuthProviderNames(user.accounts.map((a) => a.provider)) : undefined
      )

  await markEmailDeliveryResult(logId, result)

  if (!result.success) {
    return { success: false, error: result.error }
  }

  return { success: true }
}
