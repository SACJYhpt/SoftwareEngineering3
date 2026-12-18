<template>
    <section>
        <!-- 系統管理員稽核紀錄查詢：唯讀保存，不可修改或刪除 (ER-US-J01) -->
        <p class="alert alert-info" role="status">
            {{ $tr('稽核紀錄為唯讀保存（至少保存 1 年），不可修改或刪除。') }}
        </p>

        <form class="panel filters" @submit.prevent>
            <label>
                {{ $tr('開始日期（台灣時間）') }}
                <input id="audit-date-from" v-model="filters.dateFrom" type="date" />
            </label>
            <label>
                {{ $tr('結束日期（台灣時間）') }}
                <input id="audit-date-to" v-model="filters.dateTo" type="date" />
            </label>
            <label>
                {{ $tr('操作者 ID') }}
                <input
                    id="audit-actor-id"
                    v-model.trim="filters.actorId"
                    type="text"
                    inputmode="numeric"
                    :placeholder="$tr('輸入操作者編號，例如 1')"
                />
            </label>
            <label>
                {{ $tr('操作類型') }}
                <select id="audit-action" v-model="filters.action">
                    <option value="">{{ $t('m_e60f5834f6e8') }}</option>
                    <option v-for="(label, key) in ACTION_LABELS" :key="key" :value="key">{{ $tr(label) }}</option>
                </select>
            </label>
            <div class="filter-actions">
                <button
                    v-if="hasActiveFilters"
                    class="btn btn-outline btn-small"
                    type="button"
                    @click="resetFilters"
                >
                    {{ $tr('重設篩選') }}
                </button>
                <button class="btn btn-outline btn-small" type="button" :disabled="loading" @click="loadInitial">
                    {{ loading ? $t('m_c38b87dd6ecf') : $t('m_5387b55bb903') }}
                </button>
            </div>
        </form>

        <p v-if="dateRangeError" class="alert alert-error" role="alert">{{ dateRangeError }}</p>
        <p v-if="loading && !loaded" class="muted">{{ $t('m_c38b87dd6ecf') }}</p>
        <p v-else-if="error" class="alert alert-error" role="alert">{{ $tr(error) }}</p>
        <template v-else>
            <p
                v-if="hasActiveFilters && hasMoreFromServer"
                class="alert alert-warn"
                role="status"
                data-testid="filter-scope-notice"
            >
                {{ $tr('目前僅在已載入的 {0} 筆紀錄中篩選，若需查詢更早紀錄請點擊「載入更早紀錄」。', [logs.length]) }}
            </p>
            <p v-if="loadMoreError" class="alert alert-error" role="alert" data-testid="load-more-error">
                {{ loadMoreError }}
            </p>
            <div class="summary-bar">
                <p class="muted">
                    {{ $tr('共 {0} 筆符合紀錄（已載入 {1} 筆）', [filteredLogs.length, logs.length]) }}
                </p>
                <button
                    v-if="hasMoreFromServer"
                    class="btn btn-outline btn-small"
                    type="button"
                    data-testid="load-more-audit"
                    :disabled="loadingMore"
                    @click="loadMore"
                >
                    {{ loadingMore ? $t('m_c38b87dd6ecf') : $tr('載入更早紀錄') }}
                </button>
            </div>

            <p v-if="pagedLogs.length === 0" class="muted empty">{{ $tr('沒有符合條件的稽核紀錄。') }}</p>
            <div v-else class="table-wrap">
                <table class="table audit-table">
                    <thead>
                        <tr>
                            <th>{{ $tr('時間（台灣時間）') }}</th>
                            <th>{{ $tr('操作者') }}</th>
                            <th>{{ $tr('操作類型') }}</th>
                            <th>{{ $tr('目標對象') }}</th>
                            <th>{{ $tr('操作內容') }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="log in pagedLogs" :key="log.id">
                            <td class="nowrap">{{ formatDateTime(log.recorded_at) }}</td>
                            <td class="nowrap">{{ $tr('使用者 #{0}', [log.actor_id]) }}</td>
                            <td class="nowrap">
                                <span :class="['badge', 'badge-' + actionTone(log.action)]">
                                    {{ actionLabel(log.action) }}
                                </span>
                            </td>
                            <td class="nowrap">{{ formatTarget(log) }}</td>
                            <td class="details-cell">{{ formatDetails(log) }}</td>
                        </tr>
                    </tbody>
                </table>
            </div>

            <div class="pager">
                <button class="btn btn-outline btn-small" type="button" :disabled="page <= 1" @click="page -= 1">
                    {{ $t('m_d1bf40b0d2ce') }}
                </button>
                <span>{{ $tr('第 {0} / {1} 頁', [page, pages]) }}</span>
                <button class="btn btn-outline btn-small" type="button" :disabled="page >= pages" @click="page += 1">
                    {{ $t('m_d44baa5198d4') }}
                </button>
            </div>
        </template>
    </section>
</template>

<script setup>
    import { computed, onMounted, reactive, ref, watch } from 'vue'
    import { request } from '../../api'
    import {
        IDENTITY_LABELS,
        ROLE_LABELS,
        formatDateTime,
        gradeLabel,
        taipeiDateKey,
    } from '../../format'
    import { tr } from '../../i18n'

    const FETCH_PAGE_SIZE = 100
    const DISPLAY_PAGE_SIZE = 20

    const ACTION_LABELS = {
        'unit_manager.assign': '指派單位管理者',
        'unit_manager.revoke': '取消單位管理者',
        'identity.correct': '身分別更正',
        'roster.export': '名單匯出',
        'event.cancel': '活動取消',
        'user.search': '使用者搜尋',
        'registration.remove': '移出報名者',
    }

    const ACTION_TONES = {
        'unit_manager.assign': 'ok',
        'unit_manager.revoke': 'warn',
        'identity.correct': 'info',
        'roster.export': 'info',
        'event.cancel': 'danger',
        'user.search': 'muted',
        'registration.remove': 'danger',
    }

    const filters = reactive({
        dateFrom: '',
        dateTo: '',
        actorId: '',
        action: '',
    })

    const units = ref([])
    const logs = ref([])
    const backendPage = ref(1)
    const hasMoreFromServer = ref(false)
    const page = ref(1)
    const loading = ref(true)
    const loadingMore = ref(false)
    const loaded = ref(false)
    const error = ref('')
    const loadMoreError = ref('')

    const unitNameMap = computed(() =>
        Object.fromEntries(units.value.map((unit) => [unit.id, unit.name])),
    )

    const hasActiveFilters = computed(() =>
        Boolean(filters.dateFrom || filters.dateTo || filters.actorId || filters.action),
    )

    const dateRangeError = computed(() => {
        if (filters.dateFrom && filters.dateTo && filters.dateFrom > filters.dateTo) {
            return tr('開始日期不可晚於結束日期，請重新選擇時間區間。')
        }
        return ''
    })

    const filteredLogs = computed(() => {
        if (dateRangeError.value) return []
        return logs.value.filter((log) => {
            if (filters.action && log.action !== filters.action) return false
            if (filters.actorId && String(log.actor_id) !== filters.actorId) return false
            if (filters.dateFrom || filters.dateTo) {
                const dateKey = taipeiDateKey(log.recorded_at)
                if (!dateKey) return false
                if (filters.dateFrom && dateKey < filters.dateFrom) return false
                if (filters.dateTo && dateKey > filters.dateTo) return false
            }
            return true
        })
    })

    const pages = computed(() => Math.max(1, Math.ceil(filteredLogs.value.length / DISPLAY_PAGE_SIZE)))

    const pagedLogs = computed(() => {
        const start = (page.value - 1) * DISPLAY_PAGE_SIZE
        return filteredLogs.value.slice(start, start + DISPLAY_PAGE_SIZE)
    })

    watch(
        () => [filters.dateFrom, filters.dateTo, filters.actorId, filters.action],
        () => {
            page.value = 1
        },
    )

    function actionLabel(action) {
        return tr(ACTION_LABELS[action]) || action
    }

    function actionTone(action) {
        return ACTION_TONES[action] || 'muted'
    }

    function unitName(unitId) {
        if (unitId == null) return '—'
        return tr(unitNameMap.value[unitId]) || tr('單位 #{0}', [unitId])
    }

    function formatTarget(log) {
        if (['unit_manager.assign', 'unit_manager.revoke', 'identity.correct'].includes(log.action)) {
            return tr('使用者 #{0}', [log.target])
        }
        if (['roster.export', 'event.cancel'].includes(log.action)) {
            return tr('活動 #{0}', [log.target])
        }
        if (log.action === 'registration.remove') {
            return tr('報名 #{0}', [log.target])
        }
        if (log.action === 'user.search') {
            return tr('使用者清單')
        }
        return log.target || '—'
    }

    function formatIdentitySnapshot(snapshot) {
        if (!snapshot || typeof snapshot !== 'object') return '—'
        const parts = [
            tr(IDENTITY_LABELS[snapshot.identity]) || snapshot.identity || '—',
            unitName(snapshot.department_id),
        ]
        if (snapshot.grade != null) {
            parts.push(gradeLabel(snapshot.grade))
        }
        return parts.join('／')
    }

    function formatDetails(log) {
        const details = log.details || {}
        switch (log.action) {
            case 'identity.correct':
                return tr('修改前：{0} → 修改後：{1}', [formatIdentitySnapshot(details.before), formatIdentitySnapshot(details.after)])
            case 'unit_manager.assign':
                return tr('指派管理單位：{0}', [unitName(details.unit_id)])
            case 'unit_manager.revoke':
                return tr('取消管理單位：{0}', [unitName(details.unit_id)])
            case 'roster.export':
                return tr('匯出正式名單（共 {0} 筆）', [details.registration_count ?? 0])
            case 'event.cancel':
                return tr('取消原因：{0}', [details.reason || '—'])
            case 'registration.remove':
                return tr('活動 #{0}；移出原因：{1}', [details.event_id ?? '—', details.reason || '—'])
            case 'user.search': {
                const parts = []
                if (details.q) parts.push(tr('關鍵字「{0}」', [details.q]))
                if (details.unit_id != null) parts.push(tr('單位：{0}', [unitName(details.unit_id)]))
                if (details.role) parts.push(tr('角色：{0}', [tr(ROLE_LABELS[details.role]) || details.role]))
                if (details.page != null) parts.push(tr('第 {0} 頁', [details.page]))
                return parts.length ? parts.join('；') : tr('查詢全部使用者')
            }
            default: {
                const entries = Object.entries(details)
                return entries.length ? JSON.stringify(details) : '—'
            }
        }
    }

    function resetFilters() {
        filters.dateFrom = ''
        filters.dateTo = ''
        filters.actorId = ''
        filters.action = ''
        page.value = 1
    }

    // Never call GET /admin/users here — backend logs a new user.search audit record on every call.
    async function loadInitial() {
        loading.value = true
        error.value = ''
        loadMoreError.value = ''
        try {
            const [unitList, batch] = await Promise.all([
                request('/admin/units'),
                request(`/admin/audit-logs?page=1&page_size=${FETCH_PAGE_SIZE}`),
            ])
            units.value = Array.isArray(unitList) ? unitList : []
            logs.value = Array.isArray(batch) ? batch : []
            backendPage.value = 1
            hasMoreFromServer.value = logs.value.length >= FETCH_PAGE_SIZE
            page.value = 1
            loaded.value = true
        } catch (e) {
            error.value = e.message
        } finally {
            loading.value = false
        }
    }

    async function loadMore() {
        if (loadingMore.value || !hasMoreFromServer.value) return
        loadingMore.value = true
        loadMoreError.value = ''
        const nextPage = backendPage.value + 1
        try {
            const batch = await request(`/admin/audit-logs?page=${nextPage}&page_size=${FETCH_PAGE_SIZE}`)
            const incoming = Array.isArray(batch) ? batch : []
            const seen = new Set(logs.value.map((item) => item.id))
            logs.value = logs.value.concat(incoming.filter((item) => !seen.has(item.id)))
            backendPage.value = nextPage
            hasMoreFromServer.value = incoming.length >= FETCH_PAGE_SIZE
        } catch (e) {
            loadMoreError.value = e.message || tr('載入更早紀錄失敗，請稍後再試。')
        } finally {
            loadingMore.value = false
        }
    }

    onMounted(loadInitial)
</script>

<style scoped>
    .filters {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
        align-items: flex-end;
        padding: 16px;
        margin-bottom: 16px;
    }
    .filters label {
        display: flex;
        flex-direction: column;
        gap: 4px;
        font-weight: 600;
        font-size: 0.9rem;
    }
    .filters input,
    .filters select {
        padding: 8px 10px;
        border: 1px solid var(--border);
        border-radius: 6px;
        background: #fff;
        color: var(--text);
    }
    .filter-actions {
        display: flex;
        gap: 8px;
        align-items: center;
    }
    .summary-bar {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        margin-bottom: 10px;
    }
    .summary-bar p {
        margin: 0;
    }
    .alert-warn {
        color: var(--warn);
        background: var(--warn-bg);
    }
    .nowrap {
        white-space: nowrap;
    }
    .details-cell {
        min-width: 220px;
        overflow-wrap: anywhere;
    }
    .empty {
        padding: 32px 0;
        text-align: center;
    }
    .pager {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 16px;
        margin-top: 16px;
    }
</style>
