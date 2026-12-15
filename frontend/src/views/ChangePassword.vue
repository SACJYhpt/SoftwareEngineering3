<template>
    <main class="page narrow">
        <form class="panel" @submit.prevent="submit">
            <h1>{{ $t('m_1a5188e71dd7') }}</h1>
            <p class="muted">{{ $t('m_702c86602d9e') }}</p>
            <div class="field">
                <label>{{ $t('m_79e6c057f1f6') }}<input v-model="old" type="password" autocomplete="current-password" required /></label>
            </div>
            <div class="field">
                <label>{{ $t('m_af9f142a9521') }}<input v-model="next" type="password" autocomplete="new-password" required /></label>
            </div>
            <div class="field">
                <label>{{ $t('m_0dc2ef131f79') }}<input v-model="again" type="password" autocomplete="new-password" required /></label>
            </div>
            <p v-if="message" :class="['alert', ok ? 'alert-ok' : 'alert-error']" role="status">{{ tr(message) }}</p>
            <button class="btn" type="submit" :disabled="busy">{{ $t('m_1a5188e71dd7') }}</button>
        </form>
    </main>
</template>

<script setup>
    import { ref } from 'vue'
    import { request } from '../api'
    import { replaceToken } from '../auth'
    import { tr } from '../i18n'

    const old = ref('')
    const next = ref('')
    const again = ref('')
    const message = ref('')
    const ok = ref(false)
    const busy = ref(false)

    async function submit() {
        ok.value = false
        if (next.value.length < 8 || !/[a-z]/i.test(next.value) || !/\d/.test(next.value) || next.value !== again.value) {
            message.value = '請確認密碼規則及兩次新密碼一致'
            return
        }
        busy.value = true
        try {
            const res = await request('/me/password', {
                method: 'PATCH',
                body: { current_password: old.value, new_password: next.value },
            })
            if (res?.access_token) {
                replaceToken(res.access_token)
            }
            ok.value = true
            message.value = '修改成功，其他裝置已登出'
            old.value = next.value = again.value = ''
        } catch (e) {
            message.value = e.message
        } finally {
            busy.value = false
        }
    }
</script>

<style scoped>
    .narrow {
        max-width: 560px;
    }
    h1 {
        margin-top: 0;
    }
</style>