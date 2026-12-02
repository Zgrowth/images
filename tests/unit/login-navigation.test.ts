import { describe, expect, it } from 'vitest'
import { cleanConnectionQuery, connectionReturnTo, legacyConfigLocation } from '@/utils/login-navigation'

describe('连接入口与安全返回目标', () => {
  it.each(['/upload', '/management', '/settings'])('白名单站内目标 %s 保留', (path) => {
    expect(connectionReturnTo(path)).toBe(path)
  })
  it.each(['https://example.test', '//example.test', '/upload?token=fixture', '/unknown', ['settings'], null])('其他返回目标回退上传页', (path) => {
    expect(connectionReturnTo(path)).toBe('/upload')
  })
  it('旧配置与 focus / auto 依据实际配置动态进入流程', () => {
    expect(connectionReturnTo('/config')).toBe('/upload')
    expect(legacyConfigLocation({}, { complete: true, hasDirectory: true })).toEqual({ path: '/upload', query: {} })
    expect(legacyConfigLocation({}, { complete: true, hasDirectory: false })).toEqual({ path: '/upload', query: { directory: '1' } })
    expect(legacyConfigLocation({ focus: '1' }, { complete: true, hasDirectory: true })).toEqual({ path: '/', query: { jump: '0', returnTo: '/upload', focus: '1' } })
    expect(legacyConfigLocation({ auto: '1' }, { complete: false, hasDirectory: false })).toEqual({ path: '/', query: { jump: '0', returnTo: '/upload', auto: '1' } })
  })

  it('连接入口清理旧查询并保留白名单返回目标', () => {
    expect(cleanConnectionQuery({ auto: '1', focus: '1', returnTo: '/settings' })).toEqual({ jump: '0', returnTo: '/settings' })
  })
})
