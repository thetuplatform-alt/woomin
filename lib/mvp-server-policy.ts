export const MVP_ALLOWED_BFF_RUNTIME_IDS = [] as const

const allowedMutations = new Set<string>()

export function isMvpBffRuntimeAllowed(_runtimeId: string): boolean {
  return false
}

export function isMvpMutationAllowed(operationId: string): boolean {
  return allowedMutations.has(operationId)
}

export function isMvpExternalLaunchAllowed(): boolean {
  return false
}

export const MVP_DISABLED_RESPONSE_BODY = Object.freeze({
  error: 'mvp_feature_disabled',
})
