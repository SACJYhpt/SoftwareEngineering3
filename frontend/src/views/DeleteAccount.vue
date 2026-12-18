<template>
    <main class="page narrow">
        <form class="panel" @submit.prevent="submit">
            <h1>{{ $t('m_fa167463b571') }}</h1>
            <p class="muted">{{ $tr('刪除不可復原。尚未截止的報名會自動取消並釋出名額；歷史出席與匿名稽核紀錄依系統規則保留。') }}</p>
            <p v-if="restricted" class="alert alert-info">{{ $t('m_fce8d8651e6d') }}</p>
            <div class="field">
                <label>{{ $t('m_6e25cb2224f0') }}<input v-model="password" type="password" autocomplete="current-password" required /></label>
            </div>
            <div class="field">
                <label>{{ $t('m_6eed87484ecb') }}<input v-model="confirmation" required /></label>
            </div>
            <p v-if="error" class="alert alert-error" role="alert">{{ $tr(error) }}</p>
            <ul v-if="blockers.length" class="blocker-list">
                <li v-for="e in blockers" :key="e.id" class="blocker-item">
                    <span>{{ e.name }}</span>
                    <router-link class="btn btn-outline btn-small" :to="`/events/${e.id}/cancellation-request`">
                        {{ $t('m_a74e5f92e89e') }}
                    </router-link>
                </li>
            </ul>
            <button class="btn btn-danger" type="submit" :disabled="restricted || busy || confirmation !== confirmWord || !password">
                {{ $t('m_483f4c415481') }}
            </button>
        </form>
    </main>
</template>

<script setup>
    import { computed, ref } from 'vue'
    import { useRouter } from 'vue-router'
    import { request } from '../api'
    import { auth, clearSession } from '../auth'
    import { i18n, tr } from '../i18n'

    const router = useRouter()
    const password = ref('')
    const confirmation = ref('')
    const error = ref('')
    const blockers = ref([])
    const busy = ref(false)
    // The word the prompt asks for, in the language of the page.
    const confirmWord = computed(() => i18n.global.t('deleteConfirmWord'))

    const restricted = computed(
        () => auth.user?.role === 'admin' || auth.user?.role === 'manager' || Boolean(auth.user?.managed_units?.length),
    )

    async function submit() {
        if (restricted.value || confirmation.value !== confirmWord.value || busy.value) return
        busy.value = true
        error.value = ''
        blockers.value = []
        try {
            await request('/me/account-deletion', {
                method: 'POST',
                body: { password: password.value, confirm: true },
            })
            clearSession()
            await router.replace({ path: '/', query: { deleted: '1' } })
        } catch (e) {
            error.value = e.code === 'ACCOUNT_HAS_MANAGEMENT_ROLE' ? tr('須先請系統管理員取消管理權限') : e.message
            blockers.value = Array.isArray(e.detail?.events) ? e.detail.events : []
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
    .blocker-list {
        list-style: none;
        padding: 0;
        margin: 0 0 16px;
        display: grid;
        gap: 8px;
    }
    .blocker-item {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 10px 12px;
        border: 1px solid var(--border);
        border-radius: 6px;
        background: var(--bg);
    }
</style>