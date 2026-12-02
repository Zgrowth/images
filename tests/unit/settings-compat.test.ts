import { beforeEach, describe, expect, it, vi } from 'vitest'
import { parseCloudSettings, saveCloudSettings } from '@/common/api/settings'
import { LS_CONFIG, LS_LEGACY_AUTHORIZATION, LS_SETTINGS, SS_GLOBAL_SETTINGS } from '@/common/constant/storage'
import { CompressEncoderEnum, ImageLinkTypeEnum, ImageSortEnum, ThemeModeEnum } from '@/common/model'
import { pinia, store } from '@/stores'
import { usePicxStore } from '@/stores/picx-store'
import { requestResult } from '@/utils/request'
import { createCloudSettingsFixture, createLegacySettingsFixture, createRepositoryFixture } from '../fixtures/ui-redesign'

vi.mock('@/utils/request', () => ({ default: vi.fn(), requestResult: vi.fn() }))

describe('旧设置兼容与云文件边界', () => {
  beforeEach(() => {
    localStorage.clear()
    sessionStorage.clear()
    vi.mocked(requestResult).mockReset()
    usePicxStore(pinia).$reset()
  })

  it('恢复旧本地偏好时保留原名、前缀、编码器与裸 URL 行为并补默认值', async () => {
    const legacy = createLegacySettingsFixture()
    localStorage.setItem(LS_SETTINGS, JSON.stringify(legacy))
    usePicxStore(pinia).$reset()

    const settings = store.getters.getUserSettings
    expect(settings.imageName).toEqual({ ...legacy.imageName, enableTimestamp: false })
    expect(settings.compress).toEqual({ enable: false, encoder: CompressEncoderEnum.mozJPEG })
    expect(settings.imageLinkType.selected).toBe('Fixture CDN')
    expect(settings.imageLinkType.presetList['Fixture CDN']).toEqual(legacy.imageLinkType.presetList['Fixture CDN'])
    expect(settings.imageLinkFormat.enable).toBe(false)
    expect(settings.imageLinkFormat.selected).toBe('BBCode')
    expect(settings.imageLinkFormat.presetList.map(format => format.name)).toEqual(['Markdown', 'HTML', 'BBCode'])
    expect(settings.watermark).toEqual({ ...legacy.watermark, rotate: -20, gap: 80 })
    expect(settings.management.sort).toBe(ImageSortEnum.default)
    await store.dispatch('USER_SETTINGS_PERSIST')
    expect(JSON.parse(localStorage.getItem(LS_SETTINGS) ?? 'null')).toEqual(settings)
  })

  it('忽略并清理已移除的公告偏好', async () => {
    localStorage.setItem(LS_SETTINGS, JSON.stringify({ ...createLegacySettingsFixture(), showAnnouncement: true }))
    sessionStorage.setItem(SS_GLOBAL_SETTINGS, JSON.stringify({ language: 'zh-CN', theme: 'light', showAnnouncement: true }))

    const picxStore = usePicxStore(pinia)
    picxStore.$reset()

    expect(picxStore.getUserSettings).not.toHaveProperty('showAnnouncement')
    expect(picxStore.getGlobalSettings).not.toHaveProperty('showAnnouncement')
    picxStore.SET_GLOBAL_SETTINGS({ theme: ThemeModeEnum.dark })
    expect(JSON.parse(sessionStorage.getItem(SS_GLOBAL_SETTINGS) ?? 'null')).not.toHaveProperty('showAnnouncement')
  })

  it('迁移旧 GitHub Pages 来源为 GitHub 并移除已废弃规则', () => {
    const legacy = createLegacySettingsFixture()
    const oldSettings = {
      ...legacy,
      imageLinkType: {
        selected: 'GitHub Pages',
        presetList: {
          ...legacy.imageLinkType.presetList,
          'GitHub Pages': {
            id: 'legacy-pages',
            name: 'GitHub Pages',
            rule: 'https://{{owner}}.github.io/{{repo}}/{{path}}',
          },
        },
      },
    }
    localStorage.setItem(LS_SETTINGS, JSON.stringify(oldSettings))
    const picxStore = usePicxStore(pinia)
    picxStore.$reset()

    expect(picxStore.getUserSettings.imageLinkType.selected).toBe(ImageLinkTypeEnum.GitHub)
    expect(picxStore.getUserSettings.imageLinkType.presetList).not.toHaveProperty('GitHub Pages')

    expect(picxStore.SET_USER_SETTINGS(oldSettings)).toBe(true)
    expect(picxStore.getUserSettings.imageLinkType.selected).toBe(ImageLinkTypeEnum.GitHub)
    expect(picxStore.getUserSettings.imageLinkType.presetList).not.toHaveProperty('GitHub Pages')
  })

  it('清除旧授权缓存，同时保留配置中已保存的 Token', () => {
    const config = { ...createRepositoryFixture(), token: 'fixture-saved-token' }
    localStorage.setItem(LS_CONFIG, JSON.stringify(config))
    localStorage.setItem(LS_LEGACY_AUTHORIZATION, JSON.stringify({ token: 'fixture-old-token' }))

    usePicxStore(pinia).$reset()

    expect(localStorage.getItem(LS_LEGACY_AUTHORIZATION)).toBeNull()
    expect(usePicxStore(pinia).getUserConfigInfo.token).toBe('fixture-saved-token')
  })

  it('解析包含中文水印的旧云设置，不将缺失字段误判为损坏', () => {
    const legacy = createLegacySettingsFixture()
    expect(parseCloudSettings(createCloudSettingsFixture(legacy))).toEqual(legacy)
  })

  it('损坏的云文件返回失败空值，不能冒充有效设置', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    expect(parseCloudSettings({ sha: 'fixture-corrupt', content: 'not-valid-base64%%' })).toBeNull()
    expect(parseCloudSettings({ sha: 'fixture-null', content: btoa('null') })).toBeNull()
  })

  it('云保存只序列化偏好，不包含仓库上下文或凭据字段', async () => {
    vi.mocked(requestResult).mockResolvedValueOnce({ ok: false, error: { kind: 'not-found', retryable: false } }).mockResolvedValueOnce({ ok: true, data: { content: { sha: 'fixture-saved' } } })
    const settings = store.getters.getUserSettings
    expect(await saveCloudSettings(settings, createRepositoryFixture())).toBe(true)

    const payload: unknown = vi.mocked(requestResult).mock.calls[1]?.[0].data
    if (!payload || typeof payload !== 'object' || !('content' in payload) || typeof payload.content !== 'string') {
      throw new Error('Expected a cloud settings content payload')
    }
    const bytes = Uint8Array.from(atob(payload.content), char => char.charCodeAt(0))
    const cloudSettings: unknown = JSON.parse(new TextDecoder().decode(bytes))
    expect(cloudSettings).toEqual(settings)
    for (const key of ['token', 'owner', 'repo', 'branch', 'selectedDir', 'selectedDirList']) {
      expect(cloudSettings).not.toHaveProperty(key)
    }
    expect(vi.mocked(requestResult).mock.calls[1]?.[0].method).toBe('PUT')
  })
})
