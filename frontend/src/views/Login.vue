<template>
    <main class="page narrow"><LanguageSwitch />
        <form class="panel" novalidate @submit.prevent="onSubmit">
            <h1>{{ $t('m_da8245197eaa') }}</h1>
            <p v-if="route.query.idle" class="alert alert-info">{{ $t('m_1825e71b5b43') }}</p>
            <p v-else-if="route.query.expired" class="alert alert-info">{{ $t('m_5cc0865faa4b') }}</p>
            <p v-else-if="route.query.redirect && route.query.redirect !== '/'" class="alert alert-info">{{ $t('m_f485735e78dd') }}</p>
            <div :class="['field', { invalid: errors.email }]">
                <label for="email" class="required">{{ $t('m_42b4f441662a') }}</label>
                <input id="email" v-model="email" type="email" autocomplete="username" />
                <span v-if="errors.email" class="error">{{ $tr(errors.email) }}</span>
            </div>
            <div :class="['field', { invalid: errors.password }]">
                <label for="password" class="required">{{ $t('m_6e25cb2224f0') }}</label>
                <input id="password" v-model="password" type="password" autocomplete="current-password" />
                <span v-if="errors.password" class="error">{{ $tr(errors.password) }}</span>
            </div>
            <div v-if="formError" class="alert alert-error" role="alert">{{ $tr(formError) }}</div>
            <!-- 帳密正確但尚未驗證信箱 (ER-US-A01、A03) -->
            <ResendVerification v-if="needsVerification" :email="email.trim()" />
            <button class="btn btn-large" type="submit" :disabled="submitting">{{ submitting ? $t('m_3a3059c3d5ba') : $t('m_da8245197eaa') }}</button>
            <p class="links">
                <router-link to="/forgot-password">{{ $t('m_1befc9459d79') }}</router-link>
                <router-link to="/register">{{ $t('m_fd27cf3e9c07') }}</router-link>
                <router-link to="/faq">{{ $t('m_1b3b6e16ee58') }}</router-link>
            </p>
        </form>
    </main>
</template>

<script setup>
import LanguageSwitch from '../components/LanguageSwitch.vue'

    import { reactive, ref } from 'vue'
    import { useRoute, useRouter } from 'vue-router'
    import { login } from '../auth'
    import { safeRedirect } from '../format'
    import ResendVerification from '../components/ResendVerification.vue'
    import { tr } from '../i18n'

    const route = useRoute()
    const router = useRouter()
    const email = ref('')
    const password = ref('')
    const errors = reactive({ email: '', password: '' })
    const formError = ref('')
    const submitting = ref(false)
    const needsVerification = ref(false)

    async function onSubmit() {
        errors.email = email.value.trim() ? '' : tr('請輸入信箱')
        errors.password = password.value ? '' : tr('請輸入密碼')
        formError.value = ''
        needsVerification.value = false
        if (errors.email || errors.password) return
        submitting.value = true
        try {
            await login(email.value.trim(), password.value)
            // ER-US-D02: back to the page that asked for login, never to an outside site.
            router.replace(safeRedirect(route.query.redirect))
        } catch (e) {
            formError.value = e.message
            needsVerification.value = e.code === 'EMAIL_NOT_VERIFIED'
            password.value = ''
        } finally {
            submitting.value = false
        }
    }
</script>

<style scoped>
    .narrow {
        max-width: 440px;
    }
    h1 {
        margin-top: 0;
    }
    .links {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: 8px 16px;
        margin: 16px 0 0;
        font-size: 0.92rem;
    }
</style>
