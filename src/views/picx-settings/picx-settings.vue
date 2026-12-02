<script setup lang="ts">
import SettingsSyncFeedback from '@/components/settings-sync-feedback.vue'
import LinkSharingSettings from './components/link-sharing-settings.vue'
import UploadProcessingSettings from './components/upload-processing-settings.vue'
</script>

<template>
  <div class="settings-page-container">
    <SettingsSyncFeedback />
    <UploadProcessingSettings />
    <LinkSharingSettings />
  </div>
</template>

<style lang="stylus">
@import "picx-settings.styl"
</style>
