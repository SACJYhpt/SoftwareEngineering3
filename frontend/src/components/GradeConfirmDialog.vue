<template>
    <!-- 每學年首次登入時請學生確認年級 (ER-US-A11) -->
    <div v-if="visible" class="dialog-backdrop" role="presentation">
        <section class="dialog panel" role="dialog" aria-modal="true" aria-labelledby="grade-title">
            <h2 id="grade-title">{{ $t('m_800c5c9cffee') }}</h2>
            <p class="muted">{{ $tr('新學年開始，請確認你目前的年級，系統會以此判斷報名資格。') }}</p>
            <form @submit.prevent="submit">
                <div class="field">
                    <label for="confirm-grade" class="required">{{ $t('m_e5709b804ec9') }}</label>
                    <select id="confirm-grade" v-model="grade" required>
                        <option v-for="item in GRADES" :key="item.value" :value="item.value">{{ $tr(item.label) }}</option>
                    </select>
                    <span class="hint">{{ $t('m_30a919208e7d') }}</span>
                </div>
                <p v-if="error" class="alert alert-error" role="alert">{{ $tr(error) }}</p>
                <button class="btn" type="submit" :disabled="busy">{{ $t('m_86a07295c547') }}</button>
            </form>
        </section>
    </div>
</template>

<script setup>
    import { computed, ref, watch } from 'vue'
    import { request } from '../api'
    import { auth, refreshUser } from '../auth'
    import { GRADES } from '../format'

    const visible = computed(() => auth.user?.identity === 'student' && auth.user?.grade_confirmation_required === true)
    const grade = ref('')
    const error = ref('')
    const busy = ref(false)

    watch(visible, (shown) => {
        if (shown) grade.value = auth.user.grade
    }, { immediate: true })

    async function submit() {
        busy.value = true
        error.value = ''
        try {
            await request('/me/grade-confirmation', { method: 'POST', body: { grade: grade.value } })
            await refreshUser()
        } catch (e) {
            error.value = e.message
        } finally {
            busy.value = false
        }
    }
</script>

<style scoped>
    .dialog-backdrop {
        position: fixed;
        inset: 0;
        z-index: 350;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        background: rgba(0, 0, 0, 0.45);
    }
    .dialog {
        width: min(100%, 420px);
    }
    .dialog h2 {
        margin-top: 0;
    }
</style>
