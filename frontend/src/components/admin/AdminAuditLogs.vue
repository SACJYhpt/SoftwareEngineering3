<template>
    <section>
        <!-- 系統管理員稽核紀錄查詢：唯讀保存，不可修改或刪除 (ER-US-J01) -->
        <p class="alert alert-info" role="status">
            稽核紀錄為唯讀保存（至少保存 1 年），不可修改或刪除。
        </p>

        <form class="panel filters" @submit.prevent>
            <label>
                開始日期（台灣時間）
                <input id="audit-date-from" v-model="filters.dateFrom" type="date" />
            </label>
            <label>
                結束日期（台灣時間）
                <input id="audit-date-to" v-model="filters.dateTo" type="date" />
            </label>
            <label>
                操作者 ID
                <input
                    id="audit-actor-id"
                    v-model.trim="filters.actorId"
                    type="text"
                    inputmode="numeric"
                    placeholder="輸入操作者編號，例如 1"
                />
            </label>
            <label>
                操作類型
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
                    重設篩選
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
                目前僅在已載入的 {{ logs.length }} 筆紀錄中篩選，若需查詢更早紀錄請點擊「載入更早紀錄」。
            </p>
            <p v-if="loadMoreError" class="alert alert-error" role="alert" data-testid="load-more-error">
                {{ loadMoreError }}
            </p>
            <div class="summary-bar">
                <p class="muted">
                    共 {{ filteredLogs.length }} 筆符合紀錄（已載入 {{ logs.length }} 筆）
                </p>
                <button
                    v-if="hasMoreFromServer"
                    class="btn btn-outline btn-small"
                    type="button"
                    data-testid="load-more-audit"
                    :disabled="loadingMore"
                    @click="loadMore"
                >
                    {{ loadingMore ? $t('m_c38b87dd6ecf') : '載入更早紀錄' }}
                </button>
            </div>

            <p v-if="pagedLogs.length === 0" class="muted empty">沒有符合條件的稽核紀錄。</p>
            <div v-else class="table-wrap">
                <table class="table audit-table">
                    <thead>
                        <tr>
                            <th>時間（台灣時間）</th>
                            <th>操作者</th>
                            <th>操作類型</th>
                            <th>目標對象</th>
                            <th>操作內容</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="log in pagedLogs" :key="log.id">
                            <td class="nowrap">{{ formatDateTime(log.recorded_at) }}</td>
                            <td class="nowrap">使用者 #{{ log.actor_id }}</td>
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
                <span>第 {{ page }} / {{ pages }} 頁</span>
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
            return '開始日期不可晚於結束日期，請重新選擇時間區間。'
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
        return ACTION_LABELS[action] || action
    }

    function actionTone(action) {
        return ACTION_TONES[action] || 'muted'
    }

    function unitName(unitId) {
        if (unitId == null) return '—'
        return unitNameMap.value[unitId] || `單位 #${unitId}`
    }

    function formatTarget(log) {
        if (['unit_manager.assign', 'unit_manager.revoke', 'identity.correct'].includes(log.action)) {
            return `使用者 #${log.target}`
        }
        if (['roster.export', 'event.cancel'].includes(log.action)) {
            return `活動 #${log.target}`
        }
        if (log.action === 'registration.remove') {
            return `報名 #${log.target}`
        }
        if (log.action === 'user.search') {
            return '使用者清單'
        }
        return log.target || '—'
    }

    function formatIdentitySnapshot(snapshot) {
        if (!snapshot || typeof snapshot !== 'object') return '—'
        const parts = [
            IDENTITY_LABELS[snapshot.identity] || snapshot.identity || '—',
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
                return `修改前：${formatIdentitySnapshot(details.before)} → 修改後：${formatIdentitySnapshot(details.after)}`
            case 'unit_manager.assign':
                return `指派管理單位：${unitName(details.unit_id)}`
            case 'unit_manager.revoke':
                return `取消管理單位：${unitName(details.unit_id)}`
            case 'roster.export':
                return `匯出正式名單（共 ${details.registration_count ?? 0} 筆）`
            case 'event.cancel':
                return `取消原因：${details.reason || '—'}`
            case 'registration.remove':
                return `活動 #${details.event_id ?? '—'}；移出原因：${details.reason || '—'}`
            case 'user.search': {
                const parts = []
                if (details.q) parts.push(`關鍵字「${details.q}」`)
                if (details.unit_id != null) parts.push(`單位：${unitName(details.unit_id)}`)
                if (details.role) parts.push(`角色：${ROLE_LABELS[details.role] || details.role}`)
                if (details.page != null) parts.push(`第 ${details.page} 頁`)
                return parts.length ? parts.join('；') : '查詢全部使用者'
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
            loadMoreError.value = e.message || '載入更早紀錄失敗，請稍後再試。'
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
