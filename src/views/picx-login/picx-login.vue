<template>
  <section class="login-container">
    <header class="connection-intro">
      <h1 id="connection-title">
        {{ $t('connection.title') }}
      </h1>
      <p>{{ $t('connection.description') }}</p>
      <ol class="connection-steps">
        <li v-for="(step, index) in ['connect', 'configure', 'share']" :key="step" :class="{ active: index === 0 }">
          <span class="step-number">{{ index + 1 }}</span>
          {{ $t(`connection.steps.${step}`) }}
        </li>
      </ol>
    </header>
    <div class="connection-cards">
      <form class="connection-card" @submit.prevent="submitLogin">
        <div class="card-heading">
          <span class="login-icon"><PicxIcon name="key-round" :size="28" /></span>
        </div>
        <h2 id="login-title">
          {{ $t('connection.login_title') }}
        </h2>
        <p id="login-description">
          {{ $t('connection.login_description') }}
        </p>
        <div class="login-method-field">
          <label>{{ $t('connection.login_method_label') }}</label>
          <el-radio-group v-model="loginMethod" :disabled="pending" @change="resetCredential">
            <el-radio value="password">
              {{ $t('connection.password_method') }}
            </el-radio>
            <el-radio value="token">
              {{ $t('connection.token_method') }}
            </el-radio>
          </el-radio-group>
        </div>
        <div class="token-field">
          <label for="connection-repository">{{ $t('connection.repository_label') }}</label>
          <div class="token-input-wrap" :class="{ invalid: repositoryErrorKey }">
            <input
              id="connection-repository"
              ref="repositoryInput"
              v-model="repositoryDraft"
              type="text"
              :placeholder="$t('connection.repository_placeholder')"
              autocomplete="off"
              autocapitalize="none"
              spellcheck="false"
              :disabled="pending"
              @input="repositoryRequired = false"
            >
          </div>
          <p v-if="repositoryErrorKey" id="repository-error" class="connection-error" role="alert">
            {{ $t(repositoryErrorKey) }}
          </p>
        </div>
        <div class="token-field">
          <label for="connection-credential">{{ $t(credentialLabelKey) }}</label>
          <div class="token-input-wrap" :class="{ invalid: credentialErrorKey }">
            <input
              id="connection-credential"
              ref="credentialInput"
              v-model="credentialDraft"
              :type="credentialVisible ? 'text' : 'password'"
              :placeholder="$t(credentialPlaceholderKey)"
              :autocomplete="loginMethod === 'password' ? 'current-password' : 'off'"
              autocapitalize="none"
              spellcheck="false"
              :disabled="pending"
              @input="credentialRequired = false; credentialErrorKeyOverride = ''"
            >
            <button type="button" class="picx-icon-button" :title="$t(credentialVisible ? 'connection.hide_credential' : 'connection.show_credential')" :disabled="pending" @click="credentialVisible = !credentialVisible">
              <PicxIcon :name="credentialVisible ? 'eye-off' : 'eye'" :size="18" />
            </button>
          </div>
          <p v-if="credentialErrorKey" id="credential-error" class="connection-error" role="alert">
            {{ $t(credentialErrorKey) }}
          </p>
        </div>
        <div class="login-actions">
          <el-button native-type="submit" :loading="pending" :disabled="pending">
            <PicxIcon name="key-round" :size="18" />{{ $t('connection.login_continue') }}
          </el-button>
        </div>
      </form>
    </div>
    <p v-if="loggedInAccount" class="login-container__account">
      <PicxIcon name="github" :size="20" />
      <i18n-t keypath="connection.logged_in_account" tag="span">
        <template #account>
          <strong>{{ loggedInAccount }}</strong>
        </template>
      </i18n-t>
    </p>
    <p v-if="pending" class="connection-progress" role="status">
      {{ $t(progressKey) }}
    </p>
  </section>
</template>

<script setup lang="ts">
/* eslint vue/block-order: ["error", { order: ["template", "script", "style"] }] */
import { computed, nextTick, onMounted, ref, useTemplateRef } from 'vue'
import { fetchGitHubToken } from '@/common/api'
import { INIT_REPO_NAME } from '@/common/constant'
import PicxIcon from '@/components/picx-icon/picx-icon.vue'
import { useGithubConnection } from '@/composables/use-github-connection'
import router from '@/router'
import { store } from '@/stores'
import { cleanConnectionQuery, connectionReturnTo } from '@/utils/login-navigation'

const { connection, busy, connect, restore } = useGithubConnection()
const loginMethod = ref<'password' | 'token'>('password')
const repositoryDraft = ref(INIT_REPO_NAME)
const repositoryRequired = ref(false)
const repositoryInput = useTemplateRef<HTMLInputElement>('repositoryInput')
const loggedInAccount = computed(() => {
  const config = store.getters.getUserConfigInfo
  return config.logined ? config.owner : ''
})
const credentialDraft = ref('')
const credentialVisible = ref(false)
const credentialRequired = ref(false)
const credentialErrorKeyOverride = ref('')
const passwordPending = ref(false)
const credentialInput = useTemplateRef<HTMLInputElement>('credentialInput')
const pending = computed(() => passwordPending.value || busy.value)
const repositoryErrorKey = computed(() => repositoryRequired.value ? 'connection.repository_required' : '')
const credentialLabelKey = computed(() => loginMethod.value === 'password' ? 'connection.password_label' : 'connection.token_label')
const credentialPlaceholderKey = computed(() => loginMethod.value === 'password' ? 'connection.password_placeholder' : 'connection.token_placeholder')
const credentialErrorKey = computed(() => {
  if (credentialRequired.value)
    return loginMethod.value === 'password' ? 'connection.password_required' : 'connection.token_required'
  if (credentialErrorKeyOverride.value)
    return credentialErrorKeyOverride.value
  if (passwordPending.value)
    return ''
  if (connection.value.phase !== 'failed')
    return ''
  const kind = connection.value.error.kind
  return ['initialization-failed', 'storage-unavailable'].includes(kind)
    ? `connection.${kind}`
    : `request_error.${kind}`
})
const progressKey = computed(() => {
  if (passwordPending.value)
    return 'connection.password_verifying'
  return connection.value.phase === 'initializing'
    ? `connection.step_${connection.value.step}`
    : 'connection.validating'
})

async function submitLogin() {
  if (pending.value)
    return
  repositoryRequired.value = !repositoryDraft.value.trim()
  credentialRequired.value = !credentialDraft.value.trim()
  credentialErrorKeyOverride.value = ''
  if (repositoryRequired.value) {
    repositoryInput.value?.focus()
    return
  }
  if (credentialRequired.value) {
    credentialInput.value?.focus()
    return
  }
  passwordPending.value = true
  try {
    let token = credentialDraft.value
    if (loginMethod.value === 'password') {
      const tokenResult = await fetchGitHubToken(credentialDraft.value)
      if (!tokenResult.ok) {
        credentialErrorKeyOverride.value = tokenResult.error.kind === 'unauthenticated'
          ? 'connection.password_invalid'
          : `request_error.${tokenResult.error.kind}`
        return
      }
      token = tokenResult.data
    }
    passwordPending.value = false
    if (await connect(token, repositoryDraft.value.trim())) {
      credentialDraft.value = ''
      credentialVisible.value = false
      await router.replace(connectionReturnTo(router.currentRoute.value.query.returnTo))
    }
  }
  finally {
    passwordPending.value = false
  }
}

function resetCredential() {
  credentialDraft.value = ''
  credentialVisible.value = false
  credentialRequired.value = false
  credentialErrorKeyOverride.value = ''
}

async function initializeConnectionPage() {
  const query = router.currentRoute.value.query
  const target = connectionReturnTo(query.returnTo)
  if (query.focus === '1') {
    await router.replace({ path: '/', query: cleanConnectionQuery(query) })
    await nextTick()
    credentialInput.value?.focus()
    return
  }
  if (query.auto === '1') {
    await router.replace({ path: '/', query: cleanConnectionQuery(query) })
    if (await restore())
      await router.replace(target)
    return
  }
  const config = store.getters.getUserConfigInfo
  if (query.jump !== '0' && config.token && config.logined && config.owner && config.repo && config.branch) {
    await router.replace({ path: '/upload', query: config.selectedDir ? {} : { directory: '1' } })
  }
}

onMounted(initializeConnectionPage)
</script>

<style scoped lang="stylus">
@import './picx-login.styl'
</style>
