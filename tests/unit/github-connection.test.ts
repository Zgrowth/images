import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '@/common/api/connection'
import { INIT_REPO_NAME, LS_CONFIG, LS_MANAGEMENT } from '@/common/constant'
import { DirModeEnum } from '@/common/model'
import { useGithubConnection } from '@/composables/use-github-connection'
import { connectGitHub } from '@/services/github-connection'
import { pinia } from '@/stores'
import { usePicxStore } from '@/stores/picx-store'
import { createRepositoryFixture } from '../fixtures/ui-redesign'

vi.mock('@/common/api/connection', () => ({
  verifyGitHubAccount: vi.fn(),
  getConnectionRepository: vi.fn(),
  createConnectionRepository: vi.fn(),
  verifyConnectionBranch: vi.fn(),
  getConnectionBranches: vi.fn(),
  initializeConnectionRepository: vi.fn(),
}))

const account = { id: 42, login: 'fixture-owner', name: 'Fixture', email: null, avatar_url: '' }
const repository = { owner: { login: account.login }, name: INIT_REPO_NAME, private: false, default_branch: 'actual-default', permissions: { push: true } }
const missing = { ok: false, error: { kind: 'not-found', status: 404, retryable: false } } as const
const input = { token: 'fixture-invalid-credential', previous: { owner: '', repo: '', branch: '' } }
const run = (previous = input.previous, current = () => true, repoName?: string) => connectGitHub({ ...input, repoName, previous }, () => {}, current)

beforeEach(() => {
  vi.restoreAllMocks()
  vi.resetAllMocks()
  localStorage.clear()
  sessionStorage.clear()
  usePicxStore(pinia).$reset()
  vi.mocked(api.verifyGitHubAccount).mockResolvedValue({ ok: true, data: account })
  vi.mocked(api.getConnectionRepository).mockResolvedValue({ ok: true, data: repository })
  vi.mocked(api.createConnectionRepository).mockResolvedValue({ ok: true, data: repository })
  vi.mocked(api.verifyConnectionBranch).mockResolvedValue({ ok: true, data: { name: 'actual-default' } })
  vi.mocked(api.getConnectionBranches).mockResolvedValue({ ok: true, data: [] })
  vi.mocked(api.initializeConnectionRepository).mockResolvedValue({ ok: true, data: { commit: { sha: 'fixture-commit' } } })
})

describe('可重入的 GitHub 连接与初始化', () => {
  it('自动恢复已保存的 Token 并重新验证', async () => {
    const store = usePicxStore(pinia)
    Object.assign(store.getUserConfigInfo, { token: input.token })
    expect(await useGithubConnection().restore()).toBe(true)
    expect(api.verifyGitHubAccount).toHaveBeenCalledTimes(1)
    expect(store.connection.phase).toBe('connected')
  })

  it('首次初始化仅在确认 404 后创建，并验证真实默认分支', async () => {
    vi.mocked(api.getConnectionRepository).mockResolvedValueOnce(missing)
    vi.mocked(api.verifyConnectionBranch).mockResolvedValueOnce(missing)
    expect(await run()).toMatchObject({ ok: true, data: { repository: { branch: 'actual-default' }, reuseDirectory: false } })
    expect(api.createConnectionRepository).toHaveBeenCalledTimes(1)
    expect(api.initializeConnectionRepository).toHaveBeenCalledWith(input.token, account.login, INIT_REPO_NAME, 'actual-default')
  })

  it('不存在时创建登录表单指定的仓库', async () => {
    const repoName = 'my-image-library'
    vi.mocked(api.getConnectionRepository).mockResolvedValueOnce(missing)
    vi.mocked(api.createConnectionRepository).mockResolvedValueOnce({
      ok: true,
      data: { ...repository, name: repoName },
    })
    vi.mocked(api.verifyConnectionBranch).mockResolvedValueOnce(missing).mockResolvedValueOnce({
      ok: true,
      data: { name: 'actual-default' },
    })

    expect(await run(input.previous, () => true, repoName)).toMatchObject({
      ok: true,
      data: { repository: { repo: repoName, branch: 'actual-default' }, reuseDirectory: false },
    })
    expect(api.getConnectionRepository).toHaveBeenCalledWith(input.token, account.login, repoName)
    expect(api.createConnectionRepository).toHaveBeenCalledWith(input.token, repoName)
    expect(api.initializeConnectionRepository).toHaveBeenCalledWith(input.token, account.login, repoName, 'actual-default')
  })

  it('已有仓库复用已保存分支，重连保留目录与浏览路径', async () => {
    const store = usePicxStore(pinia)
    Object.assign(store.getUserConfigInfo, createRepositoryFixture(), {
      token: 'fixture-old',
      branch: 'custom-branch',
      dirMode: DirModeEnum.newDir,
      selectedDir: 'albums/旧目录',
      selectedDirList: ['albums', '旧目录'],
      viewDir: 'other',
    })
    expect(await useGithubConnection().connect(input.token)).toBe(true)
    expect(api.createConnectionRepository).not.toHaveBeenCalled()
    expect(api.initializeConnectionRepository).not.toHaveBeenCalled()
    expect(api.verifyConnectionBranch).toHaveBeenCalledWith(input.token, account.login, createRepositoryFixture().repo, 'custom-branch')
    expect(store.getUserConfigInfo).toMatchObject({ selectedDir: 'albums/旧目录', selectedDirList: ['albums', '旧目录'], viewDir: 'other', branch: 'custom-branch' })
    expect(store.connection).toMatchObject({ phase: 'connected', visibility: 'public' })
  })

  it('优先使用登录表单指定的仓库名', async () => {
    const repoName = 'my-image-library'
    vi.mocked(api.getConnectionRepository).mockResolvedValueOnce({
      ok: true,
      data: { ...repository, name: repoName },
    })
    expect(await run(input.previous, () => true, repoName)).toMatchObject({
      ok: true,
      data: { repository: { repo: repoName }, reuseDirectory: false },
    })
    expect(api.getConnectionRepository).toHaveBeenCalledWith(input.token, account.login, repoName)
    expect(api.createConnectionRepository).not.toHaveBeenCalled()
  })

  it('同名已保存仓库复用已有目录和分支', async () => {
    const previous = { owner: account.login, repo: 'my-image-library', branch: 'custom-branch' }
    vi.mocked(api.getConnectionRepository).mockResolvedValueOnce({
      ok: true,
      data: { ...repository, name: previous.repo },
    })
    vi.mocked(api.verifyConnectionBranch).mockResolvedValueOnce({ ok: true, data: { name: previous.branch } })

    expect(await run(previous, () => true, previous.repo)).toMatchObject({
      ok: true,
      data: { repository: previous, reuseDirectory: true },
    })
    expect(api.getConnectionRepository).toHaveBeenCalledWith(input.token, account.login, previous.repo)
    expect(api.createConnectionRepository).not.toHaveBeenCalled()
  })

  it('切换账户后不保留旧媒体缓存，保存失败仍保持旧身份', async () => {
    const store = usePicxStore(pinia)
    Object.assign(store.getUserConfigInfo, createRepositoryFixture())
    store.DIR_IMAGE_LIST_ADD_DIR('old-account-only')
    const oldTree = JSON.stringify(store.getDirObject)
    vi.mocked(api.verifyGitHubAccount).mockResolvedValue({ ok: true, data: { ...account, id: 99, login: 'new-fixture-owner' } })
    vi.mocked(api.getConnectionRepository).mockResolvedValue({ ok: true, data: { ...repository, owner: { login: 'new-fixture-owner' } } })
    const originalWrite = Storage.prototype.setItem
    let rejectManagement = true
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key: string, value: string) {
      if (key === LS_MANAGEMENT && rejectManagement) {
        rejectManagement = false
        throw new Error('fixture storage unavailable')
      }
      originalWrite.call(this, key, value)
    })
    expect(await useGithubConnection().connect(input.token)).toBe(false)
    expect(store.getUserConfigInfo.owner).toBe('fixture-owner')
    expect(JSON.stringify(store.getDirObject)).toBe(oldTree)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(originalWrite)
    expect(await useGithubConnection().connect(input.token)).toBe(true)
    expect(store.getUserConfigInfo.owner).toBe('new-fixture-owner')
    expect(store.getDirObject.childrenDirs).toEqual([])
    expect(JSON.parse(localStorage.getItem(LS_MANAGEMENT) ?? '{}').childrenDirs).toEqual([])
  })

  it('已指定的仓库 / 分支不可访问时不创建或替换', async () => {
    vi.mocked(api.getConnectionRepository).mockResolvedValueOnce(missing)
    expect(await run(createRepositoryFixture())).toEqual(missing)
    expect(api.createConnectionRepository).not.toHaveBeenCalled()
    vi.mocked(api.verifyConnectionBranch).mockResolvedValueOnce(missing)
    vi.mocked(api.getConnectionBranches).mockResolvedValueOnce({ ok: true, data: [{ name: 'different-branch' }] })
    expect(await run(createRepositoryFixture())).toEqual(missing)
    expect(api.initializeConnectionRepository).not.toHaveBeenCalled()
  })

  it('部分初始化失败后重试复用已创建仓库', async () => {
    vi.mocked(api.getConnectionRepository).mockResolvedValueOnce(missing)
    vi.mocked(api.verifyConnectionBranch).mockResolvedValueOnce(missing).mockResolvedValueOnce(missing)
    vi.mocked(api.initializeConnectionRepository).mockResolvedValueOnce({ ok: false, error: { kind: 'network', retryable: true } })
    expect(await run()).toMatchObject({ ok: false, error: { kind: 'network' } })
    expect(await run()).toMatchObject({ ok: true })
    expect(api.createConnectionRepository).toHaveBeenCalledTimes(1)
    expect(api.initializeConnectionRepository).toHaveBeenCalledTimes(2)
  })

  it('创建冲突重新读取，权限失败不冒充安装缺失', async () => {
    vi.mocked(api.getConnectionRepository).mockResolvedValueOnce(missing)
    vi.mocked(api.createConnectionRepository).mockResolvedValueOnce({ ok: false, error: { kind: 'service', status: 422, retryable: false } })
    expect(await run()).toMatchObject({ ok: true })
    vi.mocked(api.getConnectionRepository).mockResolvedValueOnce({ ok: false, error: { kind: 'forbidden', status: 403, retryable: false } })
    expect(await run()).toMatchObject({ ok: false, error: { kind: 'forbidden' } })
    expect(api.createConnectionRepository).toHaveBeenCalledTimes(1)
  })

  it('重复触发共用当前尝试，登出后旧响应不能提交或继续写仓库', async () => {
    let resolveAccount: (value: Awaited<ReturnType<typeof api.verifyGitHubAccount>>) => void = () => {}
    vi.mocked(api.verifyGitHubAccount).mockImplementationOnce(() => new Promise((resolve) => {
      resolveAccount = resolve
    }))
    const connection = useGithubConnection()
    const first = connection.connect(input.token)
    expect(connection.connect(input.token)).toBe(first)
    usePicxStore(pinia).LOGOUT()
    resolveAccount({ ok: true, data: account })
    expect(await first).toBe(false)
    expect(api.getConnectionRepository).not.toHaveBeenCalled()
    expect(localStorage.getItem(LS_CONFIG)).toBeNull()
    expect(usePicxStore(pinia).connection).toEqual({ phase: 'disconnected' })
    expect(usePicxStore(pinia).getUserConfigInfo.token).toBe('')
  })

  it('验证失败保留旧配置，本地保存失败不发布候选', async () => {
    const store = usePicxStore(pinia)
    Object.assign(store.getUserConfigInfo, createRepositoryFixture())
    const original = JSON.stringify(store.getUserConfigInfo)
    localStorage.setItem(LS_CONFIG, original)
    vi.mocked(api.verifyGitHubAccount).mockResolvedValueOnce({ ok: false, error: { kind: 'unauthenticated', status: 401, retryable: false } })
    expect(await useGithubConnection().connect(input.token)).toBe(false)
    expect(JSON.stringify(store.getUserConfigInfo)).toBe(original)
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage unavailable')
    })
    expect(await useGithubConnection().connect(input.token)).toBe(false)
    expect(store.connection).toMatchObject({ phase: 'failed', error: { kind: 'storage-unavailable' } })
    expect(JSON.stringify(store.getUserConfigInfo)).toBe(original)
  })
})
