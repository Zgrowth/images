import { expect, openNavigation, test } from './fixtures'

test('旧 /config 与 /login 进入真实连接页，focus 单次消费且密码为空', async ({ page, picx }) => {
  await picx.open('/config?focus=1')
  await expect(page).toHaveURL(/#\/\?jump=0&returnTo=(?:%2F|\/)upload$/)
  const password = page.getByLabel('登录密码', { exact: true })
  await expect(password).toBeFocused()
  await expect(password).toHaveValue('')
  await expect(page.locator('.config-page-container')).toHaveCount(0)
  await page.goto('/images/#/login?jump=0&returnTo=/settings')
  await expect(page).toHaveURL(/#\/\?jump=0&returnTo=(?:%2F|\/)settings$/)
  await expect(page.getByRole('button', { name: '连接', exact: true })).toBeVisible()
})

test('完整配置通过旧链接回上传，保留路径并支持返回', async ({ page, picx }) => {
  await picx.open('/upload', { savedCredential: true, connectionScenario: 'ready' })
  await expect(page.locator('.repository-context .repository-name')).toBeVisible()
  await page.goto('/images/#/config?auto=1')
  await expect(page).toHaveURL(/#\/upload$/)
  await expect(page.locator('.repository-directory')).toHaveText('/')
  await expect(page.locator('.config-page-container')).toHaveCount(0)
  await page.goto('/images/#/config?focus=1')
  await expect(page.getByLabel('登录密码', { exact: true })).toBeFocused()
  await page.goBack()
  await expect(page).toHaveURL(/#\/upload$/)
  await expect(page.locator('.repository-directory')).toHaveText('/')
})

test('auto 初始化单次消费，刷新不重复创建仓库或 README', async ({ page, picx }) => {
  let creates = 0
  let readmes = 0
  page.on('request', (request) => {
    const url = new URL(request.url())
    if (request.method() === 'POST' && url.pathname === '/user/repos')
      creates += 1
    if (request.method() === 'PUT' && url.pathname.endsWith('/contents/README.md'))
      readmes += 1
  })
  await picx.open('/config?auto=1', { partialConfiguration: true, connectionScenario: 'initialize' })
  await expect(page).toHaveURL(/#\/upload$/)
  await expect(page.locator('.repository-context .repository-name')).toBeVisible()
  expect(creates).toBe(1)
  expect(readmes).toBe(1)
  await page.reload()
  await expect(page.locator('.repository-context .repository-name')).toBeVisible()
  expect(creates).toBe(1)
  expect(readmes).toBe(1)
  expect(await page.evaluate(() => location.hash.includes('auto='))).toBe(false)
})

test('旧 auto 入口通过已保存 Token 验证后进入上传页', async ({ page, picx }) => {
  await picx.open('/config?auto=1', { savedCredential: true, connectionScenario: 'ready' })
  await expect(page).toHaveURL(/#\/upload$/)
  await expect(page.locator('.repository-context .repository-name')).toBeVisible()
})

test('已有仓库未选目录从旧入口进入共享弹窗，刷新仍能配置', async ({ page, picx }) => {
  await picx.open('/config', { savedCredential: true, missingDirectory: true, connectionScenario: 'ready' })
  await expect(page).toHaveURL(/#\/upload$/)
  const dialog = page.getByRole('dialog', { name: '配置上传目录', exact: true })
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await page.reload()
  await expect(dialog).toBeVisible()
  await dialog.locator('.directory-modes').getByText('根目录', { exact: true }).click()
  await dialog.getByRole('button', { name: '保存目录', exact: true }).click()
  await expect(page.locator('.repository-directory')).toHaveText('/')
})

test('重连返回白名单目标，配置导航消失', async ({ page, picx }, info) => {
  await picx.open('/?jump=0&returnTo=/settings', { connectionScenario: 'ready' })
  await page.getByLabel('登录密码', { exact: true }).fill('fixture-password')
  await page.getByRole('button', { name: '连接', exact: true }).click()
  await expect(page).toHaveURL(/#\/settings$/)
  await openNavigation(page)
  const navigation = page.locator('#picx-primary-navigation')
  await expect(navigation.getByRole('link', { name: '图床配置', exact: true })).toHaveCount(0)
  await navigation.getByRole('link', { name: '上传图片', exact: true }).click()
  await expect(page.locator('.repository-context .repository-name')).toBeVisible()
  if (info.project.name === 'desktop-chrome') {
    await page.setViewportSize({ width: 1440, height: 1080 })
    await page.screenshot({ path: 'docs/UI/evidence/p2/t015-connected-upload-1440.png', fullPage: true })
  }
})
