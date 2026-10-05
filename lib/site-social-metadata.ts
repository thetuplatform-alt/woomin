import type { Metadata } from 'next'
import { resolveLoginReturnTo } from '@/lib/auth-return-to'

export const BESTAPPSTORE_OG_IMAGE_PATH =
  '/images/og/bestappstore-og-1200x630.png'
export const LUMI_SERIES_OG_IMAGE_PATH =
  '/images/og/lumi-series-og-1200x630.png'

export const LUMI_SERIES_URL = 'https://bestappstore.co.uk/lumi-series'
export const LUMI_SERIES_TITLE =
  'Lumi Series｜陪你工作、創作，也陪你過生活'
export const LUMI_SERIES_DESCRIPTION =
  'Lumi 把生活、幼教、創作與營運中常做、常卡住的事情，整理成可以直接使用的 Web Apps 與 AI Skills。'

export const NORMAL_LOGIN_METADATA: Metadata = {
  title: '登入 | BestAppStore',
  description: '登入 BestAppStore 會員帳號，前往您已取得的系列服務。',
}

export const LUMI_SERIES_SOCIAL_METADATA: Metadata = {
  title: { absolute: LUMI_SERIES_TITLE },
  description: LUMI_SERIES_DESCRIPTION,
  alternates: { canonical: LUMI_SERIES_URL },
  openGraph: {
    type: 'website',
    locale: 'zh_TW',
    url: LUMI_SERIES_URL,
    siteName: 'BestAppStore',
    title: LUMI_SERIES_TITLE,
    description: LUMI_SERIES_DESCRIPTION,
    images: [
      {
        url: LUMI_SERIES_OG_IMAGE_PATH,
        width: 1200,
        height: 630,
        alt: LUMI_SERIES_TITLE,
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: LUMI_SERIES_TITLE,
    description: LUMI_SERIES_DESCRIPTION,
    images: [LUMI_SERIES_OG_IMAGE_PATH],
  },
}

export function resolveLoginPageMetadata(params: {
  returnTo?: unknown
  callbackUrl?: unknown
}): Metadata {
  const safeReturnTo = resolveLoginReturnTo(params)
  return safeReturnTo === '/lumi-series'
    ? LUMI_SERIES_SOCIAL_METADATA
    : NORMAL_LOGIN_METADATA
}
