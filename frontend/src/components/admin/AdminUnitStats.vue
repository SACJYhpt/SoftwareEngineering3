<template>
    <section>
        <!-- 各單位有效活動與報名聚合統計：對應後端雙層 GROUP BY + HAVING + COUNT/SUM/AVG -->
        <div class="stats-head">
            <p class="muted stats-desc">
                {{ $t('m_unit_stats_desc') }}
            </p>
            <button
                class="btn btn-outline btn-small"
                type="button"
                data-testid="refresh-unit-stats"
                :disabled="loading"
                @click="load"
            >
                {{ loading ? $t('m_c38b87dd6ecf') : $t('m_5387b55bb903') }}
            </button>
        </div>

        <p v-if="loading && !loaded" class="muted">{{ $t('m_c38b87dd6ecf') }}</p>
        <div v-else-if="error" class="alert alert-error" role="alert">
            {{ $tr(error) }}
            <button class="btn btn-outline btn-small retry-btn" type="button" @click="load">
                {{ $t('m_a7d12db24f8a') }}
            </button>
        </div>
        <p v-else-if="items.length === 0" class="alert alert-info" role="status">
            {{ $t('m_unit_stats_empty') }}
        </p>
        <div v-else :class="['table-wrap', { refreshing: loading }]">
            <table class="table stats-table">
                <thead>
                    <tr>
                        <th>{{ $t('m_unit_stats_col_unit') }}</th>
                        <th>{{ $t('m_469fb16b34e6') }}</th>
                        <th class="num">{{ $t('m_unit_stats_col_events') }}</th>
                        <th class="num">{{ $t('m_unit_stats_col_registered') }}</th>
                        <th class="num">{{ $t('m_unit_stats_col_total_cap') }}</th>
                        <th class="num">{{ $t('m_unit_stats_col_avg_cap') }}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="item in items" :key="item.unit_id" :data-testid="`unit-stat-row-${item.unit_id}`">
                        <td>
                            <router-link :to="`/units/${item.unit_id}`" class="unit-link">
                                {{ $tr(item.unit_name) }}
                            </router-link>
                        </td>
                        <td>
                            <span :class="['badge', kindTone(item.unit_kind)]">
                                {{ kindLabel(item.unit_kind) }}
                            </span>
                        </td>
                        <td class="num">{{ item.event_count }}</td>
                        <td class="num"><strong>{{ item.registered_count }}</strong></td>
                        <td class="num">
                            <span v-if="item.total_capacity == null" class="badge badge-muted">
                                {{ $t('m_unit_stats_unlimited') }}
                            </span>
                            <template v-else>{{ item.total_capacity }}</template>
                        </td>
                        <td class="num">
                            <span v-if="item.avg_capacity == null" class="badge badge-muted">
                                {{ $t('m_unit_stats_unlimited') }}
                            </span>
                            <template v-else>{{ formatAvgCapacity(item.avg_capacity) }}</template>
                        </td>
                    </tr>
                </tbody>
            </table>
        </div>
    </section>
</template>

<script setup>
    import { onMounted, ref } from 'vue'
    import { request } from '../../api'
    import { UNIT_KIND_LABELS } from '../../format'
    import { tr } from '../../i18n'

    const KIND_TONES = {
        department: 'badge-info',
        office: 'badge-ok',
        club: 'badge-warn',
    }

    const items = ref([])
    const loading = ref(true)
    const loaded = ref(false)
    const error = ref('')

    function kindLabel(kind) {
        return tr(UNIT_KIND_LABELS[kind] || kind || '—')
    }

    function kindTone(kind) {
        return KIND_TONES[kind] || 'badge-muted'
    }

    function formatAvgCapacity(value) {
        return Number(value).toFixed(1)
    }

    async function load() {
        loading.value = true
        error.value = ''
        try {
            const response = await request('/admin/stats/units')
            items.value = Array.isArray(response?.items) ? response.items : []
            loaded.value = true
        } catch (e) {
            error.value = e.message
        } finally {
            loading.value = false
        }
    }

    onMounted(load)
</script>

<style scoped>
    .stats-head {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        margin-bottom: 16px;
    }
    .stats-desc {
        margin: 0;
        flex: 1 1 280px;
    }
    .refreshing {
        opacity: 0.6;
        transition: opacity 0.15s;
    }
    .stats-table .num {
        text-align: right;
        white-space: nowrap;
    }
    .unit-link {
        font-weight: 600;
        text-decoration: none;
    }
    .unit-link:hover {
        text-decoration: underline;
    }
    .retry-btn {
        margin-left: 8px;
    }
</style>
