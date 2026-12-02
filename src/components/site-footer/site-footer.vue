<script setup lang="ts">
import BrandLogo from '@/components/brand-logo/brand-logo.vue'
</script>

<template>
  <footer class="site-footer">
    <div class="footer-content">
      <div class="footer-brand">
        <BrandLogo />
      </div>
    </div>
  </footer>
</template>

<style scoped lang="stylus">
.site-footer {
  flex-shrink 0
  width 100%
  border-top 1px solid var(--picx-color-border)

  .footer-content {
    display flex
    align-items center
    justify-content space-between
    box-sizing border-box
    gap var(--picx-space-6)
    width calc(100% - 64px)
    max-width var(--picx-content-max-width)
    margin 0 auto
    padding 24px 0
  }

  @media (max-width $picx-mobile-breakpoint) {
    .footer-content {
      justify-content center
      width calc(100% - 32px)
    }
  }
}
</style>
