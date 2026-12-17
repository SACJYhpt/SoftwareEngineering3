<template>
    <main class="page narrow">
        <section v-if="done" class="panel">
            <h1>{{ $t('m_b40405b37bd6') }}</h1>
            <p class="alert alert-ok">{{ $tr('請使用新密碼登入。其他裝置上的登入已全部登出。') }}</p>
            <router-link class="btn btn-large" to="/login">{{ $t('m_8c61cde6ac33') }}</router-link>
        </section>
        <section v-else-if="!token" class="panel">
            <h1>{{ $t('m_7eb92021edcb') }}</h1>
            <p class="alert alert-error">{{ $tr('連結不完整，請直接開啟重設密碼信中的連結。') }}</p>
            <router-link to="/forgot-password">{{ $tr('重新申請重設連結') }}</router-link>
        </section>
        <form v-else class="panel" novalidate @submit.prevent="onSubmit">
            <h1>{{ $t('m_7eb92021edcb') }}</h1>
            <div :class="['field', { invalid: errors.password }]">
                <label for="password" class="required">{{ $t('m_af9f142a9521') }}</label>
                <input id="password" v-model="password" type="password" autocomplete="new-password" />
                <span class="hint">{{ $t('m_eb902b5263d8') }}</span>
                <span v-if="errors.password" class="error">{{ $tr(errors.password) }}</span>
            </div>
            <div :class="['field', { invalid: errors.confirm }]">
                <label for="confirm" class="required">{{ $t('m_0dc2ef131f79') }}</label>
                <input id="confirm" v-model="confirm" type="password" autocomplete="new-password" />
                <span v-if="errors.confirm" class="error">{{ $tr(errors.confirm) }}</span>
            </div>
            <template v-if="formError">
                <p class="alert alert-error" role="alert">{{ $tr(formError) }}</p>
                <p v-if="linkInvalid"><router-link to="/forgot-password">{{ $tr('重新申請重設連結') }}</router-link></p>
            </template>
            <button class="btn btn-large" type="submit" :disabled="busy || linkInvalid">{{ busy ? $tr('處理中…') : $tr('確認重設密碼') }}</button>
        </form>
    </main>
</template>

<script setup>
    import { onBeforeUnmount, reactive, ref } from 'vue'
    import { request } from '../api'
    import { takeTokenFromHash } from '../format'
    import { tr } from '../i18n'

    const token = ref(takeTokenFromHash())
    const password = ref('')
    const confirm = ref('')
    const errors = reactive({ password: '', confirm: '' })
    const formError = ref('')
    const linkInvalid = ref(false)
    const busy = ref(false)
    const done = ref(false)

    async function onSubmit() {
        errors.password = password.value.length >= 8 && /[A-Za-z]/.test(password.value) && /[0-9]/.test(password.value)
            ? '' : tr('密碼至少 8 碼，且須同時包含英文字母與數字')
        errors.confirm = confirm.value === password.value ? '' : tr('兩次輸入的密碼不一致')
        formError.value = ''
        if (errors.password || errors.confirm) return
        busy.value = true
        try {
            await request('/auth/reset-password', { method: 'POST', body: { token: token.value, password: password.value }, withAuth: false })
            done.value = true
        } catch (e) {
            linkInvalid.value = e.code === 'LINK_INVALID'
            formError.value = linkInvalid.value ? tr('連結已失效（超過 1 小時或已使用過），請重新申請。') : e.message
        } finally {
            busy.value = false
        }
    }

    // A newer link opened in the same tab only changes the #hash.
    function onHashChange() {
        const next = takeTokenFromHash()
        if (!next) return
        token.value = next
        done.value = false
        linkInvalid.value = false
        formError.value = ''
    }
    window.addEventListener('hashchange', onHashChange)
    onBeforeUnmount(() => window.removeEventListener('hashchange', onHashChange))
</script>

<style scoped>
    .narrow {
        max-width: 480px;
    }
    h1 {
        margin-top: 0;
    }
</style>
