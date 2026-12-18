<template>
    <!-- 發布新版本：個資告知 (A02)、主辦規範 (I16)、常見問題 (B17)；舊版本保留 -->
    <section class="panel">
        <div class="kinds" role="radiogroup" :aria-label="$tr('文件類型')">
            <label v-for="(info, key) in KINDS" :key="key" :class="{ active: kind === key }">
                <input v-model="kind" type="radio" :value="key" /> {{ $tr(info.label) }}
            </label>
        </div>
        <p class="muted">{{ $tr(KINDS[kind].hint) }}</p>
        <p v-if="current" class="muted">{{ $tr('目前為第 {0} 版，發布於 {1}。', [current.version, formatDateTime(current.published_at)]) }}</p>
        <p v-else-if="!loading" class="alert alert-info">{{ $tr('尚未發布。{0}', [$tr(KINDS[kind].missing)]) }}</p>
        <div class="field">
            <label for="content" class="required">{{ bilingual ? $tr('中文內容') : $tr('內容') }}</label>
            <textarea id="content" v-model="content" rows="14"></textarea>
        </div>
        <!-- 個資告知與常見問題須同時發布中英文；主辦規範僅提供中文 (ER-US-B16) -->
        <div v-if="bilingual" class="field">
            <label for="english" class="required">{{ $tr('英文內容') }}</label>
            <textarea id="english" v-model="english" rows="14"></textarea>
        </div>
        <p v-if="message" :class="['alert', message.ok ? 'alert-ok' : 'alert-error']" role="status">{{ $tr(message.text) }}</p>
        <button class="btn" type="button" :disabled="busy || !content.trim() || (bilingual && !english.trim()) || unchanged" @click="publish">
            {{ busy ? $t('m_2be42d456516') : $t('m_b2fb5e79c703') }}
        </button>
    </section>
</template>

<script setup>
    import { computed, ref, watch } from 'vue'
    import { request } from '../../api'
    import { formatDateTime } from '../../format'
    import { tr } from '../../i18n'

    const KINDS = {
        privacy: { label: '個資告知', path: '/privacy-notice', hint: '註冊時顯示並要求同意。發布新版後，新註冊者須同意新版本。',
                   missing: '未發布前無法註冊。' },
        organizer: { label: '主辦規範', path: '/organizer-terms', hint: '活動管理者發布活動前須確認目前版本；發布新版後須重新確認，既有活動不受影響。',
                     missing: '未發布前無法建立活動。' },
        faq: { label: '常見問題', path: '/faq', hint: '內容須與目前已上線的規則一致（例如取消期限）。頁面會顯示最後更新時間。',
               missing: '' },
    }
    const kind = ref('privacy')
    const current = ref(null)
    const content = ref('')
    const english = ref('')
    const loading = ref(true)
    const busy = ref(false)
    const message = ref(null)

    const bilingual = computed(() => kind.value !== 'organizer')
    const publishedEnglish = ref('')
    const unchanged = computed(() => current.value && current.value.content === content.value.trim() &&
        (!bilingual.value || publishedEnglish.value === english.value.trim()))

    async function fetchEnglish(path) {
        try {
            return (await request(`${path}?locale=en`, { withAuth: false })).content
        } catch (e) {
            if (e.code === 'DOCUMENT_TRANSLATION_MISSING') return '' // published before R4
            throw e
        }
    }

    async function load() {
        loading.value = true
        const wanted = kind.value
        const { path } = KINDS[wanted]
        message.value = null
        current.value = null
        content.value = english.value = publishedEnglish.value = ''
        try {
            const published = await request(bilingual.value ? `${path}?locale=zh-TW` : path, { withAuth: false })
            const translated = wanted === 'organizer' ? '' : await fetchEnglish(path)
            if (wanted !== kind.value) return // another document was chosen meanwhile
            current.value = published
            content.value = published.content
            english.value = publishedEnglish.value = translated
        } catch (e) {
            if (e.code !== 'DOCUMENT_NOT_PUBLISHED') message.value = { ok: false, text: e.message }
        } finally {
            loading.value = false
        }
    }

    async function publish() {
        if (!window.confirm(tr('確定要發布新版「{0}」嗎？', [tr(KINDS[kind.value].label)]))) return
        busy.value = true
        try {
            const result = await request(`/admin/documents/${kind.value}`, { method: 'POST', body: { content: content.value, ...(bilingual.value ? { content_en: english.value } : {}) } })
            await load() // clears the message, so set it afterwards
            message.value = { ok: true, text: tr('已發布第 {0} 版。', [result.version]) }
        } catch (e) {
            message.value = { ok: false, text: e.message }
        } finally {
            busy.value = false
        }
    }

    watch(kind, load, { immediate: true })
</script>

<style scoped>
    .kinds {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        margin-bottom: 8px;
    }
    .kinds label {
        display: inline-flex;
        gap: 6px;
        align-items: center;
        padding: 6px 12px;
        border: 1px solid var(--border);
        border-radius: 999px;
        cursor: pointer;
        font-weight: 600;
    }
    .kinds label.active {
        border-color: var(--brand);
        color: var(--brand);
        background: var(--info-bg);
    }
</style>
