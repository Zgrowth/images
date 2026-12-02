import type { ApiResult } from '@/utils/request/types'
import { requestResult } from '@/utils/request'

type GitHubTokenResponse
  = | { success: true, data: { token: string } }
    | { success: false }

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value))
}

function isGitHubTokenResponse(value: unknown): value is GitHubTokenResponse {
  if (!isRecord(value) || typeof value.success !== 'boolean')
    return false
  if (value.success === false)
    return true
  return value.success === true
    && isRecord(value.data)
    && typeof value.data.token === 'string'
    && Boolean(value.data.token.trim())
}

export async function fetchGitHubToken(password: string): Promise<ApiResult<string>> {
  const result = await requestResult({
    baseURL: 'https://open.952737.xyz',
    url: '/api/github-token-get',
    method: 'POST',
    data: { type: 'zgrowth', password },
  }, isGitHubTokenResponse)

  if (!result.ok)
    return result
  if (!result.data.success)
    return { ok: false, error: { kind: 'unauthenticated', status: 401, retryable: false } }

  return { ok: true, data: result.data.data.token.trim() }
}
