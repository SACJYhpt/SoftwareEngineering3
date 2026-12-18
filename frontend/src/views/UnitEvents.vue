<template>
    <main class="page">
        <router-link to="/" class="back-link">{{ $t('m_2664d489b823') }}</router-link>
        <div v-if="unit" class="page-head">
            <h1>{{ $tr(unit.name) }}</h1>
            <span v-if="!unit.is_active" class="badge badge-muted">{{ $t('m_d989e55188c9') }}</span>
        </div>
        <h1 v-else>{{ name || $t('m_7c32aa450283') }}</h1>

        <p v-if="error" class="alert alert-error" role="alert">{{ $tr(error) }}</p>
        <p v-else-if="loading" class="muted">{{ $t('m_c38b87dd6ecf') }}</p>
        <p v-else-if="!rows.length" class="muted empty">{{ $t('m_5b2e95dcaf65') }}</p>
        <div v-else class="event-grid">
            <EventCard v-for="e in rows" :key="e.id" :event="e" />
        </div>
    </main>
</template>

<script setup>
    import { ref, watch } from 'vue'
    import { useRoute } from 'vue-router'
    import { request } from '../api'
    import EventCard from '../components/EventCard.vue'

    const route = useRoute()
    const unit = ref(null)
    const name = ref('')
    const rows = ref([])
    const error = ref('')
    const loading = ref(false)
    let seq = 0

    watch(
        () => route.params.id,
        async (id) => {
            const current = ++seq
            loading.value = true
            rows.value = []
            unit.value = null
            name.value = ''
            error.value = ''
            try {
                const encodedId = encodeURIComponent(id)
                const [unitData, firstPage] = await Promise.all([
                    request(`/units/${encodedId}`, { withAuth: false }),
                    request(`/events?unit_id=${encodedId}&include_past=true`, { withTotal: true, guestRetry: true }),
                ])
                const all = Array.isArray(firstPage?.data) ? [...firstPage.data] : (Array.isArray(firstPage) ? [...firstPage] : [])
                const total = typeof firstPage?.total === 'number' ? firstPage.total : all.length
                while (all.length < total) {
                    const nextPage = await request(
                        `/events?unit_id=${encodedId}&include_past=true&limit=100&offset=${all.length}`,
                        { withTotal: true, guestRetry: true },
                    )
                    const batch = Array.isArray(nextPage?.data) ? nextPage.data : []
                    if (!batch.length) break
                    all.push(...batch)
                }
                if (current === seq) {
                    unit.value = unitData
                    name.value = unitData?.name || ''
                    rows.value = all
                }
            } catch (e) {
                if (current === seq) error.value = e.message
            } finally {
                if (current === seq) loading.value = false
            }
        },
        { immediate: true },
    )
</script>

<style scoped>
    .back-link {
        display: inline-block;
        margin-bottom: 16px;
        text-decoration: none;
        font-weight: 600;
    }
    .event-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
        gap: 20px;
    }
    .empty {
        padding: 32px 0;
        text-align: center;
    }
</style>