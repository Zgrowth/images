<script setup lang="ts">
import HeaderContent from '@/components/header-content/header-content.vue'
import SiteFooter from '@/components/site-footer/site-footer.vue'
</script>

<template>
  <div class="main-container">
    <HeaderContent />
    <main class="main-content border-box">
      <router-view />
    </main>
    <SiteFooter />
  </div>
</template>

<style scoped lang="stylus">
@import "./main-container.styl"
</style>
