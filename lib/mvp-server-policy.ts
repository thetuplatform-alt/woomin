export const MVP_ALLOWED_BFF_RUNTIME_IDS = [] as const
export const MVP_ALLOWED_LUMI_EXTERNAL_WEB_APP_SLUGS = [] as const

const allowedMutations = new Set<string>()
const allowedLumiExternalWebAppSlugs = new Set<string>(
  MVP_ALLOWED_LUMI_EXTERNAL_WEB_APP_SLUGS
)

export function isMvpBffRuntimeAllowed(_runtimeId: string): boolean {
  return false
}

export function isMvpMutationAllowed(operationId: string): boolean {
  return allowedMutations.has(operationId)
}

export function isMvpExternalLaunchAllowed(): boolean {
  return false
}

export function isMvpLumiExternalWebAppAllowed(
  slug: string,
  runtimeType: string
): boolean {
  return (
    runtimeType === 'EXTERNAL_WEB_APP' &&
    allowedLumiExternalWebAppSlugs.has(slug)
  )
}

export const MVP_DISABLED_RESPONSE_BODY = Object.freeze({
  error: 'mvp_feature_disabled',
})
