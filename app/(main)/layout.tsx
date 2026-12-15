// app/(main)/layout.tsx
// 前台頁面佈局
// 包含 Header、Footer 和 Session Provider

import { SessionProvider } from '@/components/providers/session-provider'
import { PostHogIdentify } from '@/components/common/posthog-identify'
import { MetaPixelInit } from '@/components/common/meta-pixel-events'
import { MainHeader } from '@/components/layouts/main-header'
import { MainFooter } from '@/components/layouts/main-footer'
import { MainLayoutFrame } from '@/components/layouts/main-layout-frame'
import { getAnalyticsSettings } from '@/lib/analytics-settings'
import { getPublicSiteSettings } from '@/lib/site-settings-public'
import { isPublicShowcaseModeEnabled } from '@/lib/public-showcase-policy'

interface MainLayoutProps {
  children: React.ReactNode
}

export default async function MainLayout({ children }: MainLayoutProps) {
  const showcaseMode = isPublicShowcaseModeEnabled()
  const [analytics, siteSettings] = await Promise.all([
    getAnalyticsSettings(),
    getPublicSiteSettings(),
  ])

  const layout = (
    <>
      {!showcaseMode && <PostHogIdentify />}
      {analytics.metaPixelId && <MetaPixelInit pixelId={analytics.metaPixelId} />}
      <MainLayoutFrame
        header={
          <MainHeader
            showcaseMode={showcaseMode}
            siteName={siteSettings.siteName}
            siteLogo={siteSettings.siteLogo}
            brandDisplayName={siteSettings.brandDisplayName}
            brandSubtitle={siteSettings.brandSubtitle}
            headerLeftLinks={siteSettings.headerLeftLinks}
            headerRightLinks={siteSettings.headerRightLinks}
          />
        }
        footer={<MainFooter />}
      >
        {children}
      </MainLayoutFrame>
    </>
  )

  return showcaseMode ? layout : <SessionProvider>{layout}</SessionProvider>
}
