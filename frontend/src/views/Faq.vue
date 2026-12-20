<template>
    <!-- 常見問題，不需登入；內容由系統管理員發布 (ER-US-B17) -->
    <main class="page narrow">
        <section class="panel">
            <h1>{{ $t('m_1b3b6e16ee58') }}</h1>
            <p v-if="loading" class="muted">{{ $t('m_c38b87dd6ecf') }}</p>
            <p v-else-if="error" class="alert alert-error">{{ tr(error) }}</p>
            <template v-else>
                <p class="muted">{{ $tr('最後更新：{0}（第 {1} 版）', [formatDateTime(faq.published_at), faq.version]) }}</p>
                <p v-if="locale === 'en' && faq.locale !== 'en'" class="alert alert-info">{{ $tr('英文版尚未發布，以下為中文版。') }}</p>
                <div class="content">{{ faq.content }}</div>
            </template>
        </section>
    </main>
</template>

<script setup>
    import { watch, ref } from 'vue'
    import { locale, tr } from '../i18n'
    import { fetchDocument } from '../documents'
    import { formatDateTime } from '../format'

    const faq = ref(null)
    const loading = ref(true)
    const error = ref('')

    let sequence=0
    watch(locale, async () => {
        const id=++sequence; loading.value=true; error.value=''
        try {
            const data = await fetchDocument('/faq'); if(id===sequence) faq.value=data
        } catch (e) {
            if(id===sequence) error.value = e.code === 'DOCUMENT_NOT_PUBLISHED' ? tr('常見問題尚未發布。') : e.message
        } finally {
            if(id===sequence) loading.value = false
        }
    }, {immediate:true})
</script>

<style scoped>
    .narrow {
        max-width: 760px;
    }
    h1 {
        margin-top: 0;
    }
    .content {
        white-space: pre-line;
        line-height: 1.8;
    }
</style>
