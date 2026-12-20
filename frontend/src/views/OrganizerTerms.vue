<template>
    <main class="page narrow">
        <h1>{{ $t('m_7bf405322a62') }}</h1>
        <p class="muted">{{ $tr('活動管理者首次發布活動前，或規範更新後，須閱讀並確認目前版本。') }}</p>
        <p v-if="locale==='en'">{{ tr('本內容僅提供中文') }}</p><OrganizerTermsPanel @acknowledged="acknowledged = true" />
        <p v-if="acknowledged" class="next">
            <router-link class="btn" to="/events/new">{{ $t('m_f6c739323d67') }}</router-link>
            <router-link class="btn btn-outline" to="/manage">{{ $t('m_40c9af212908') }}</router-link>
        </p>
    </main>
</template>

<script setup>
import {locale,tr} from '../i18n'
    import { ref } from 'vue'
    import OrganizerTermsPanel from '../components/OrganizerTermsPanel.vue'

    const acknowledged = ref(false)
</script>

<style scoped>
    .narrow {
        max-width: 760px;
    }
    h1 {
        margin-top: 0;
    }
    .next {
        display: flex;
        gap: 8px;
        margin-top: 16px;
    }
</style>
