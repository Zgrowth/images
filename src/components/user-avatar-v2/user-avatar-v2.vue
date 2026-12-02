<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import HeaderMenu from '@/components/header-menu/header-menu.vue'
import PicxIcon from '@/components/picx-icon/picx-icon.vue'
import { useStore } from '@/stores'
import { connectionLocation } from '@/utils/login-navigation'

const router = useRouter()
const route = useRoute()
const store = useStore()
const user = computed(() => store.getters.getUserConfigInfo)
const loginTarget = computed(() => connectionLocation(route.path))

const onLogout = async () => {
  const target = loginTarget.value
  await store.dispatch('LOGOUT')
  await router.replace(target)
  // 保留完整重载边界，终止现有页面与后台同步任务。
  window.location.reload()
}
</script>

<template>
  <template v-if="!user.logined">
    <RouterLink class="picx-icon-button start-link" :to="loginTarget" :title="$t('header.get_started')">
      <PicxIcon name="user-round" />
    </RouterLink>
  </template>
  <HeaderMenu v-else :label="$t('header.account_for', { account: user.owner })" wide>
    <template #trigger>
      <span class="avatar">
        <img v-if="user.avatarUrl" :src="user.avatarUrl" alt="" referrerpolicy="no-referrer">
        <PicxIcon v-else name="user-round" :size="20" />
      </span>
      <span class="account-name">{{ user.owner }}</span>
      <PicxIcon name="chevron-down" :size="16" />
    </template>
    <template #default="{ close }">
      <RouterLink role="menuitem" :to="loginTarget" @click="close">
        <PicxIcon name="refresh-cw" />
        {{ $t('header.reconnect') }}
      </RouterLink>
      <button type="button" role="menuitem" @click="onLogout">
        <PicxIcon name="log-out" />
        {{ $t('logout') }}
      </button>
    </template>
  </HeaderMenu>
</template>

<style scoped lang="stylus">
@import "user-avatar-v2.styl"
</style>
