<template>
    <!-- 中英文切換：訪客存在瀏覽器，登入者存到帳號 (ER-US-B16) -->
    <div class="language-switch">
        <select aria-label="Language / 語言" :value="locale" :disabled="busy" @change="change($event.target.value)">
            <option value="zh-TW">繁體中文</option>
            <option value="en">English</option>
        </select>
        <small v-if="error" role="status">{{ $tr('語言偏好尚未同步至帳號') }}</small>
    </div>
</template>

<script setup>
    import { ref } from 'vue'
    import { request } from '../api'
    import { auth, save } from '../auth'
    import { applyLocale, locale, saveGuestLocale } from '../i18n'

    const busy = ref(false)
    const error = ref(false)

    async function change(value) {
        applyLocale(value)
        error.value = false
        if (!auth.token) {
            saveGuestLocale(value)
            return
        }
        busy.value = true
        try {
            await request('/me/preferences', { method: 'PATCH', body: { locale: value } })
            if (auth.user) {
                auth.user.locale = value
                save()
            }
        } catch {
            error.value = true
        } finally {
            busy.value = false
        }
    }
</script>

<style scoped>
    .language-switch {
        display: flex;
        flex-wrap: wrap;
        gap: 4px;
        align-items: center;
        max-width: 100%;
    }
    .language-switch select {
        max-width: 100%;
    }
</style>
