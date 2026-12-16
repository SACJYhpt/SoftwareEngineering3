<template>
    <main class="page">
        <h1>{{ $t('m_57219d05a267') }}</h1>
        <div class="tabs" role="tablist">
            <button v-for="item in TABS" :key="item.key" role="tab" :aria-selected="tab === item.key"
                    :class="{ active: tab === item.key }" @click="tab = item.key">
                {{ $tr(item.label) }}
            </button>
        </div>
        <KeepAlive>
            <component :is="current" />
        </KeepAlive>
    </main>
</template>

<script setup>
    import { computed, ref, watch } from 'vue'
    import { useRoute } from 'vue-router'
    import AdminUsers from '../components/admin/AdminUsers.vue'
    import AdminUnits from '../components/admin/AdminUnits.vue'
    import AdminEventTypes from '../components/admin/AdminEventTypes.vue'
    import AdminDocuments from '../components/admin/AdminDocuments.vue'
    import AdminEmails from '../components/admin/AdminEmails.vue'
    import AdminBackups from '../components/admin/AdminBackups.vue'
    import AdminAuditLogs from '../components/admin/AdminAuditLogs.vue'
    import AdminUnitStats from '../components/admin/AdminUnitStats.vue'

    const TABS = [
        { key: 'users', label: '使用者與權限', component: AdminUsers }, // ER-US-I01、I02、I12
        { key: 'units', label: '單位', component: AdminUnits }, // ER-US-I06
        { key: 'types', label: '活動類型', component: AdminEventTypes }, // ER-US-I05
        { key: 'stats', label: '單位統計', component: AdminUnitStats }, // SQL 單位活動與報名聚合統計
        { key: 'documents', label: '公告文件', component: AdminDocuments }, // ER-US-A02、B17、I16
        { key: 'audit', label: '稽核紀錄', component: AdminAuditLogs }, // ER-US-J01
        { key: 'emails', label: '寄信紀錄', component: AdminEmails }, // ER-US-J02
        { key: 'backups', label: '備份', component: AdminBackups }, // ER-US-J03
    ]

    const route = useRoute()
    const validTabKeys = new Set(TABS.map((item) => item.key))

    function resolveTab(raw) {
        return typeof raw === 'string' && validTabKeys.has(raw) ? raw : 'users'
    }

    const initialTabParam =
        route?.query?.tab ?? (typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('tab') : null)
    const tab = ref(resolveTab(initialTabParam))
    const current = computed(() => TABS.find((item) => item.key === tab.value).component)

    watch(
        () => route?.query?.tab,
        (next) => {
            if (typeof next === 'string' && validTabKeys.has(next)) {
                tab.value = next
            }
        },
    )
</script>

<style scoped>
    h1 {
        margin-top: 0;
    }
</style>
