import { beforeEach, describe, expect, it, vi } from 'vitest'
import { fetchGitHubToken } from '@/common/api/token-provider'
import { requestResult } from '@/utils/request'

vi.mock('@/utils/request', () => ({ requestResult: vi.fn() }))

beforeEach(() => vi.mocked(requestResult).mockReset())

describe('密码 Token 服务', () => {
  it('以 POST JSON 发送密码并返回去除空格的 Token', async () => {
    vi.mocked(requestResult).mockImplementationOnce(async (_config, guard) => {
      const response: unknown = { success: true, data: { token: ' fixture-token ' } }
      return guard(response)
        ? { ok: true, data: response }
        : { ok: false, error: { kind: 'invalid-response', retryable: true } }
    })

    expect(await fetchGitHubToken('fixture-password')).toEqual({ ok: true, data: 'fixture-token' })
    expect(requestResult).toHaveBeenCalledWith(expect.objectContaining({
      baseURL: 'https://open.952737.xyz',
      url: '/api/github-token-get',
      method: 'POST',
      data: { type: 'zgrowth', password: 'fixture-password' },
    }), expect.any(Function))
    const config = vi.mocked(requestResult).mock.calls[0]?.[0]
    expect(config?.params).toBeUndefined()
  })

  it('maps rejected passwords and malformed successful responses without exposing response content', async () => {
    vi.mocked(requestResult).mockImplementationOnce(async (_config, guard) => {
      const response: unknown = { success: false }
      return guard(response)
        ? { ok: true, data: response }
        : { ok: false, error: { kind: 'invalid-response', retryable: true } }
    })
    expect(await fetchGitHubToken('wrong-password')).toEqual({
      ok: false,
      error: { kind: 'unauthenticated', status: 401, retryable: false },
    })

    vi.mocked(requestResult).mockImplementationOnce(async (_config, guard) => {
      const response: unknown = { success: true, data: { token: '' } }
      return guard(response)
        ? { ok: true, data: response }
        : { ok: false, error: { kind: 'invalid-response', retryable: true } }
    })
    expect(await fetchGitHubToken('fixture-password')).toEqual({
      ok: false,
      error: { kind: 'invalid-response', retryable: true },
    })
  })
})
