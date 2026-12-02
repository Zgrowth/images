import { expect, openNavigation, test } from './fixtures'

test('仓库名必填，未填写时不请求密码服务', async ({ page, picx }) => {
  let tokenRequests = 0
  page.on('request', (request) => {
    if (new URL(request.url()).origin === 'https://open.952737.xyz')
      tokenRequests += 1
  })
  await picx.open('/?jump=0')
  await page.getByLabel('GitHub 仓库名', { exact: true }).fill('')
  await page.getByLabel('登录密码', { exact: true }).fill('fixture-password')
  await page.getByRole('button', { name: '连接', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('请输入 GitHub 仓库名。')
  expect(tokenRequests).toBe(0)
})

test('密码只通过 Token 服务 POST 正文发送，错误密码不会验证 GitHub', async ({ page, picx }) => {
  const requests: { method: string, url: string, body: string | null }[] = []
  let githubVerifications = 0
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.origin === 'https://open.952737.xyz') {
      requests.push({ method: request.method(), url: request.url(), body: request.postData() })
    }
    if (url.origin === 'https://api.github.com' && url.pathname === '/user')
      githubVerifications += 1
  })

  await picx.open('/?jump=0', { connectionScenario: 'ready' })
  await page.getByLabel('登录密码', { exact: true }).fill('bad-password')
  await page.getByRole('button', { name: '连接', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('密码错误。')
  expect(requests).toHaveLength(1)
  const request = requests[0]
  if (!request)
    throw new Error('Expected password token request')
  expect(request.method).toBe('POST')
  expect(new URL(request.url).search).toBe('')
  expect(JSON.parse(request.body ?? 'null')).toEqual({ type: 'zgrowth', password: 'bad-password' })
  expect(githubVerifications).toBe(0)
})

test('GitHub Token 登录直接验证 Token，不请求密码换取服务', async ({ page, picx }) => {
  let tokenServiceRequests = 0
  page.on('request', (request) => {
    if (new URL(request.url()).origin === 'https://open.952737.xyz')
      tokenServiceRequests += 1
  })

  await picx.open('/?jump=0', { connectionScenario: 'ready' })
  await page.getByRole('radio', { name: 'GitHub Token', exact: true }).check({ force: true })
  const tokenInput = page.getByRole('textbox', { name: 'GitHub Token', exact: true })
  await tokenInput.fill('fixture-invalid-credential')
  await page.getByRole('button', { name: '连接', exact: true }).click()
  await expect(page).toHaveURL(/#\/upload$/)
  expect(tokenServiceRequests).toBe(0)
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('PICX_IH_CONFIG') ?? '{}').token)).toBe('fixture-invalid-credential')
})

test('使用输入的仓库名，仓库不存在时自动创建', async ({ page, picx }) => {
  const creations: string[] = []
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (url.origin === 'https://api.github.com' && url.pathname === '/user/repos' && request.method() === 'POST')
      creations.push(request.postData() ?? '')
  })

  await picx.open('/?jump=0', { connectionScenario: 'initialize' })
  const repositoryInput = page.getByLabel('GitHub 仓库名', { exact: true })
  await expect(repositoryInput).toHaveValue('picx-images-hosting')
  await repositoryInput.fill('my-image-library')
  await page.getByLabel('登录密码', { exact: true }).fill('fixture-password')
  await page.getByRole('button', { name: '连接', exact: true }).click()
  await expect(page).toHaveURL(/#\/upload$/)
  expect(creations).toEqual([JSON.stringify({ name: 'my-image-library', description: 'PicX images hosting repository', private: false })])
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('PICX_IH_CONFIG') ?? '{}').repo)).toBe('my-image-library')
})

test('密码换取 Token 后验证并持久化，失败后可重试', async ({ page, picx }) => {
  let attempts = 0
  await page.route('https://api.github.com/user?*', async (route) => {
    attempts += 1
    if (attempts === 1)
      await route.fulfill({ status: 401, json: { message: 'not shown' } })
    else await route.fallback()
  })
  await picx.open('/?jump=0', { connectionScenario: 'ready' })
  const input = page.getByLabel('登录密码', { exact: true })
  await input.fill('fixture-password')
  expect(await page.evaluate(() => localStorage.getItem('PICX_IH_CONFIG'))).toBeNull()
  await input.press('Enter')
  await expect(page.getByRole('alert')).toHaveText('凭据无效，请重新连接。')
  expect(await page.evaluate(() => localStorage.getItem('PICX_IH_CONFIG'))).toBeNull()
  await expect(input).toHaveAttribute('type', 'password')
  await page.getByRole('button', { name: '连接', exact: true }).click()
  await expect(page).toHaveURL(/#\/upload$/)
  await expect(input).toHaveCount(0)
  expect(await page.evaluate(() => {
    const config = JSON.parse(localStorage.getItem('PICX_IH_CONFIG') ?? '{}')
    return { owner: config.owner, repo: config.repo, branch: config.branch, selectedDir: config.selectedDir, logined: config.logined, token: config.token }
  })).toEqual({ owner: 'fixture-owner', repo: 'picx-images-hosting', branch: 'master', selectedDir: '/', logined: true, token: 'fixture-invalid-credential' })
  expect(await page.evaluate(() => localStorage.getItem('PICX_IH_CONFIG'))).not.toContain('fixture-password')
  expect(attempts).toBe(2)
})

test('网络失败保留表单并可恢复，连接期间防重复提交', async ({ page, picx }) => {
  let attempts = 0
  await page.route('https://api.github.com/user?*', async (route) => {
    attempts += 1
    if (attempts === 1) {
      await route.abort('internetdisconnected')
    }
    else {
      await new Promise(resolve => setTimeout(resolve, 200))
      await route.fallback()
    }
  })
  await picx.open('/?jump=0', { connectionScenario: 'ready' })
  const input = page.getByLabel('登录密码', { exact: true })
  await input.fill('fixture-password')
  await input.press('Enter')
  await expect(page.getByRole('alert')).toHaveText('网络请求失败，请重试。')
  const submit = page.getByRole('button', { name: '连接', exact: true })
  await submit.click()
  await expect(submit).toBeDisabled()
  await expect(input).toBeDisabled()
  await expect(page).toHaveURL(/#\/upload$/)
  expect(attempts).toBe(2)
})

test('登录卡片桌面与 375px、长英文暗色及键盘可用', async ({ page, picx }, info) => {
  await page.setViewportSize({ width: 1440, height: 1080 })
  await picx.open('/?jump=0')
  const cards = page.locator('.connection-card')
  await expect(cards).toHaveCount(1)
  await expect(page.getByRole('button', { name: '通过 GitHub 授权登录', exact: true })).toHaveCount(0)
  expect(await cards.first().evaluate(element => Math.round(element.getBoundingClientRect().width))).toBe(520)
  if (info.project.name === 'desktop-chrome')
    await page.screenshot({ path: 'docs/UI/evidence/p2/t014-login-1440.png', fullPage: true })
  await page.setViewportSize({ width: 375, height: 812 })
  const input = page.getByLabel('登录密码', { exact: true })
  await input.focus()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: '显示凭据', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(input).toHaveAttribute('type', 'text')
  await page.keyboard.press('Enter')
  await expect(input).toHaveAttribute('type', 'password')
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await expect(input).toHaveCSS('font-size', '16px')
  if (info.project.name === 'desktop-chrome')
    await page.screenshot({ path: 'docs/UI/evidence/p2/t014-login-375.png', fullPage: true })
  await openNavigation(page)
  await page.getByRole('button', { name: '选择语言', exact: true }).click()
  await page.getByRole('menuitem', { name: 'English', exact: true }).click()
  await page.getByRole('button', { name: 'Theme', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Dark', exact: true }).click()
  await page.locator('.nav-content-container .menu-toggle').click()
  await expect(page.getByRole('heading', { name: 'Connect GitHub. Start your image hosting.' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  if (info.project.name === 'desktop-chrome')
    await page.screenshot({ path: 'docs/UI/evidence/p2/t014-login-375-en-dark.png', fullPage: true })
})
