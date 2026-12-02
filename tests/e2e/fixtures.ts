import type { Page } from '@playwright/test'
import type { DirectoryScenario } from '../fixtures/ui-redesign'
import { Buffer } from 'node:buffer'
import { test as base, expect } from '@playwright/test'
import {
  createCloudSettingsFixture,
  createDirectoryContentsFixture,
  createFailureFixture,
  createRepositoryFixture,
  createSettingsFixture,
  fixturePngBase64,
  fixtureRepository,
} from '../fixtures/ui-redesign'

interface OpenPageOptions {
  settingsWritable?: boolean
  savedRepository?: boolean
  directoryScenario?: DirectoryScenario
  language?: 'zh-CN' | 'zh-TW' | 'en'
  theme?: 'light' | 'dark' | 'system'
  processingDisabled?: boolean
  connectionScenario?: 'ready' | 'initialize'
  savedCredential?: boolean
  partialConfiguration?: boolean
  missingDirectory?: boolean
}

interface PicxFixture {
  open: (path: string, options?: OpenPageOptions) => Promise<void>
}

export const test = base.extend<{ picx: PicxFixture }>({
  serviceWorkers: 'block',
  picx: async ({ page, baseURL }, use) => {
    if (!baseURL) {
      throw new Error('Smoke requires the configured preview baseURL')
    }

    const origin = new URL(baseURL).origin
    const unexpectedRequests: string[] = []
    let contents = createDirectoryContentsFixture()
    let settings = createSettingsFixture()
    let settingsWritable = false
    let cloudSettingsFile = createCloudSettingsFixture(settings)
    let connectionScenario: OpenPageOptions['connectionScenario']
    let repositoryCreated = true
    let branchInitialized = true
    let connectionRepo = fixtureRepository.repo
    const contentPrefix = () => `/repos/${fixtureRepository.owner}/${connectionRepo}/contents/`

    await page.route('**/*', async (route) => {
      const request = route.request()
      const url = new URL(request.url())
      const method = request.method()

      if (url.origin === origin && (method === 'GET' || method === 'HEAD')) {
        await route.continue()
        return
      }

      // 登出后默认语言引导会查询地区；返回文档保留地址，绝不访问真实 IP 服务。
      if (method === 'GET' && url.origin === 'https://api.ipify.org' && url.pathname === '/') {
        await route.fulfill({ json: { ip: '203.0.113.1' } })
        return
      }
      if (method === 'GET' && url.origin === 'https://ipapi.co' && url.pathname === '/203.0.113.1/country/') {
        await route.fulfill({ contentType: 'text/plain', body: 'CN' })
        return
      }

      if (method === 'OPTIONS' && url.origin === 'https://open.952737.xyz' && url.pathname === '/api/github-token-get') {
        await route.fulfill({
          status: 204,
          headers: {
            'access-control-allow-origin': origin,
            'access-control-allow-methods': 'POST',
            'access-control-allow-headers': 'content-type',
          },
        })
        return
      }

      if (method === 'POST' && url.origin === 'https://open.952737.xyz' && url.pathname === '/api/github-token-get') {
        const payload: unknown = request.postDataJSON()
        if (!payload || typeof payload !== 'object' || Array.isArray(payload) || !('type' in payload) || !('password' in payload))
          throw new Error('Expected simulated password token request')
        if (payload.type !== 'zgrowth' || typeof payload.password !== 'string')
          throw new Error('Unexpected simulated password token request')
        await route.fulfill({
          headers: { 'access-control-allow-origin': origin },
          json: payload.password === 'bad-password'
            ? { success: false }
            : { success: true, data: { token: 'fixture-invalid-credential' } },
        })
        return
      }

      const simulatedRepository = { name: connectionRepo, private: false, default_branch: fixtureRepository.branch, owner: { login: fixtureRepository.owner }, permissions: { push: true } }
      if (connectionScenario === 'initialize' && url.origin === 'https://api.github.com') {
        if (method === 'POST' && url.pathname === '/user/repos' && !repositoryCreated) {
          const payload: unknown = request.postDataJSON()
          if (!payload || typeof payload !== 'object' || Array.isArray(payload) || !('name' in payload) || typeof payload.name !== 'string')
            throw new Error('Expected simulated repository creation payload')
          connectionRepo = payload.name
          repositoryCreated = true
          await route.fulfill({ status: 201, json: { ...simulatedRepository, name: connectionRepo } })
          return
        }
        if (method === 'PUT' && url.pathname === `/repos/${fixtureRepository.owner}/${connectionRepo}/contents/README.md` && repositoryCreated && !branchInitialized) {
          branchInitialized = true
          await route.fulfill({ status: 201, json: { commit: { sha: 'fixture-init-commit' } } })
          return
        }
      }
      if (connectionScenario && url.origin === 'https://api.github.com' && method === 'GET') {
        if (url.pathname === '/user') {
          await route.fulfill({ json: { id: 42, login: fixtureRepository.owner, name: 'Fixture User', email: null, avatar_url: '' } })
          return
        }
        const repositoryMatch = url.pathname.match(new RegExp(`^/repos/${fixtureRepository.owner}/([^/]+)$`))
        if (repositoryMatch) {
          connectionRepo = decodeURIComponent(repositoryMatch[1]!)
          if (repositoryCreated)
            await route.fulfill({ json: { ...simulatedRepository, name: connectionRepo } })
          else await route.fulfill(createFailureFixture('not-found'))
          return
        }
        if (url.pathname === `/repos/${fixtureRepository.owner}/${connectionRepo}/branches`) {
          await route.fulfill({ json: branchInitialized ? [{ name: fixtureRepository.branch }] : [] })
          return
        }
        if (url.pathname === `/repos/${fixtureRepository.owner}/${connectionRepo}/branches/${fixtureRepository.branch}`) {
          if (branchInitialized)
            await route.fulfill({ json: { name: fixtureRepository.branch } })
          else await route.fulfill(createFailureFixture('not-found'))
          return
        }
      }

      if (url.origin === 'https://api.github.com' && method === 'GET' && url.pathname === `/repos/${fixtureRepository.owner}/${fixtureRepository.repo}`) {
        await route.fulfill({ json: simulatedRepository })
        return
      }

      if (url.origin === 'https://api.github.com' && method === 'GET' && url.pathname === `/repos/${fixtureRepository.owner}/${fixtureRepository.repo}/git/ref/heads/gh-pages`) {
        await route.fulfill(createFailureFixture('not-found'))
        return
      }

      if (settingsWritable && url.origin === 'https://api.github.com' && method === 'PUT' && url.pathname === `${contentPrefix()}.settings`) {
        const payload: unknown = request.postDataJSON()
        if (!payload || typeof payload !== 'object' || !('content' in payload) || typeof payload.content !== 'string')
          throw new Error('Expected simulated settings content')
        cloudSettingsFile = { sha: 'fixture-settings-updated', content: payload.content }
        await route.fulfill({ status: 200, json: { content: { sha: cloudSettingsFile.sha } } })
        return
      }

      if (url.origin === 'https://api.github.com' && method === 'GET' && url.pathname.startsWith(contentPrefix())) {
        const requestedPath = decodeURIComponent(url.pathname.slice(contentPrefix().length))
        // 现有目录 API 将根目录 / 拼成 contents//，兼容这一明确的根路径。
        const path = requestedPath === '/' ? '' : requestedPath
        if (path === '.settings') {
          await route.fulfill({ json: cloudSettingsFile })
          return
        }
        if (path === '.deploy') {
          await route.fulfill(createFailureFixture('not-found'))
          return
        }
        if (Object.hasOwn(contents, path)) {
          await route.fulfill({ json: contents[path] })
          return
        }
      }

      if (method === 'GET' && url.origin === 'https://images.example.test' && url.pathname.endsWith('.png')) {
        await route.fulfill({ contentType: 'image/png', body: Buffer.from(fixturePngBase64, 'base64') })
        return
      }

      // 只记录方法与无 query 的路径，不记录请求头、正文或凭据。
      unexpectedRequests.push(`${method} ${url.origin}${url.pathname}`)
      await route.abort('blockedbyclient')
    })

    await use({
      open: async (path, options = {}) => {
        connectionScenario = options.connectionScenario
        repositoryCreated = options.connectionScenario !== 'initialize'
        branchInitialized = options.connectionScenario !== 'initialize'
        connectionRepo = fixtureRepository.repo
        contents = createDirectoryContentsFixture(options.directoryScenario)
        settings = createSettingsFixture()
        settingsWritable = Boolean(options.settingsWritable)
        if (options.processingDisabled) {
          settings.compress.enable = false
          settings.watermark.enable = false
        }
        cloudSettingsFile = createCloudSettingsFixture(settings)
        const savedConfig = options.savedRepository || options.savedCredential || options.partialConfiguration ? createRepositoryFixture() : null
        if (savedConfig && options.savedCredential)
          savedConfig.token = 'fixture-invalid-credential'
        if (savedConfig && options.partialConfiguration)
          Object.assign(savedConfig, { token: 'fixture-invalid-credential', repo: '', branch: '', selectedDir: '' })
        if (savedConfig && options.missingDirectory)
          Object.assign(savedConfig, { selectedDir: '', selectedDirList: [], dirMode: 'repoDir' })
        await page.evaluate(() => {
          window.name = ''
        })
        await page.addInitScript(({ config, settings, language, theme }) => {
          // 重载必须保留应用实际写入 / 登出结果，不能重新注入登录态。
          if (window.name === 'picx-ui-fixture-seeded') {
            return
          }
          window.name = 'picx-ui-fixture-seeded'
          sessionStorage.setItem('PICX_IH_GLOBAL_SETTINGS', JSON.stringify({
            language,
            theme,
          }))
          localStorage.setItem('PICX_IH_SETTINGS', JSON.stringify(settings))
          if (config) {
            localStorage.setItem('PICX_IH_CONFIG', JSON.stringify(config))
          }
        }, {
          config: savedConfig,
          settings,
          language: options.language ?? 'zh-CN',
          theme: options.theme ?? 'light',
        })
        await page.goto(`/images/#${path}`)
      },
    })

    expect(unexpectedRequests, 'Smoke must not access unlisted endpoints or perform remote writes').toEqual([])
  },
})

export { expect } from '@playwright/test'

export async function openNavigation(page: Page) {
  await expect(page.getByRole('main')).toBeVisible()
  const path = new URL(page.url()).hash.split('?')[0]
  await expect.poll(async () => (await page.locator('#picx-primary-navigation .active').getAttribute('href'))?.split('?')[0]).toBe(path)
  const toggle = page.locator('.nav-content-container .menu-toggle')
  if (await toggle.isVisible() && !await page.locator('#picx-primary-navigation').isVisible()) {
    await toggle.click()
  }
}
