<template>
    <main class="page checkin-page">
        <div class="top-nav">
            <router-link to="/manage" class="back-link">{{ $t('m_b6f39fd9162f') }}</router-link>
            <router-link :to="`/manage/events/${route.params.id}/registrations`" class="back-link">{{ $tr('完整名單') }}</router-link>
        </div>

        <p v-if="loading" class="muted">{{ $t('m_c38b87dd6ecf') }}</p>
        <p v-else-if="loadError" class="alert alert-error" role="alert">{{ loadError }}</p>

        <!-- 現場搜尋正式名單並手動報到 (ER-US-G04) -->
        <template v-else>
            <section class="panel summary-panel">
                <div class="summary-head">
                    <h1>{{ event.name }}</h1>
                    <p class="muted meta">{{ formatRange(event.start_time, event.end_time) }}</p>
                    <p v-if="event.location" class="muted meta">📍 {{ event.location }}</p>
                </div>
                <div class="count-box" aria-live="polite">
                    <span class="count-label">{{ $tr('現場報到進度') }}</span>
                    <strong class="count-value">{{ $tr('已報到 {0} ／ 正式 {1}', [checkedInCount, registrationCount]) }}</strong>
                </div>
            </section>

            <p v-if="unavailableReason" class="alert alert-warn" role="status">{{ unavailableReason }}</p>
            <p v-if="pollError" class="alert alert-warn" role="alert" data-testid="poll-error">{{ pollError }}</p>

            <form class="panel search-panel" @submit.prevent="search">
                <label for="checkin-search" class="search-label">{{ $tr('搜尋正式名單') }}</label>
                <div class="search-row">
                    <input
                        id="checkin-search"
                        v-model="query"
                        type="search"
                        maxlength="200"
                        :placeholder="$tr('輸入姓名或 Email（支援部分比對）')"
                        autocomplete="off"
                    />
                    <button class="btn" type="submit" :disabled="searching">
                        {{ searching ? $tr('搜尋中…') : $t('m_0a4379b26417') }}
                    </button>
                    <button
                        v-if="query || activeQuery"
                        class="btn btn-outline"
                        type="button"
                        :disabled="searching"
                        @click="clearSearch"
                    >
                        {{ $t('m_7b15e5e8e7bd') }}
                    </button>
                </div>
                <p class="muted hint">{{ $tr('僅搜尋本活動正式報名者（不含候補）。請點選核對後再按下「確認報到」。') }}</p>
            </form>

            <p
                v-if="feedback"
                :class="['alert', feedback.ok ? 'alert-ok' : 'alert-error']"
                :role="feedback.ok ? 'status' : 'alert'"
            >
                {{ feedback.text }}
            </p>

            <section class="panel action-bar" aria-live="polite">
                <div class="selection-summary">
                    <template v-if="selectedPerson">
                        <span class="selection-label">{{ $tr('已選擇對象') }}</span>
                        <strong class="selection-name">{{ selectedPerson.name }}</strong>
                        <span class="muted selection-detail">
                            {{ selectedPerson.department ? $tr(selectedPerson.department.name) : '—' }}｜{{ selectedPerson.email }}
                        </span>
                    </template>
                    <span v-else class="muted">{{ $tr('請先從下方清單點選一位正式報名者，再點擊「確認報到」。') }}</span>
                </div>
                <button
                    class="btn btn-large"
                    type="button"
                    data-testid="confirm-check-in"
                    :disabled="!canSubmitCheckIn"
                    @click="submitCheckIn"
                >
                    {{ submitting ? $tr('報到處理中…') : selectedPerson?.attendance_status === 'present' ? $tr('此報名者已報到') : $tr('確認報到') }}
                </button>
            </section>

            <section class="list-section">
                <div class="list-head">
                    <h2>{{ $tr('正式報名名單（{0} 筆）', [registrations.length]) }}</h2>
                    <span v-if="activeQuery" class="muted small">{{ $tr('關鍵字：「{0}」', [activeQuery]) }}</span>
                </div>

                <p v-if="searching" class="muted empty">{{ $tr('搜尋中…') }}</p>
                <p v-else-if="registrations.length === 0" class="muted empty">
                    {{ activeQuery ? $tr('查無符合條件的正式報名者。') : $tr('目前還沒有正式報名者。') }}
                </p>
                <ul v-else class="card-list">
                    <li
                        v-for="person in registrations"
                        :key="person.registration_id"
                        :class="[
                            'registrant-card',
                            {
                                selected: selectedRegistrationId === person.registration_id,
                                checked: person.attendance_status === 'present',
                            },
                        ]"
                    >
                        <label class="card-select">
                            <input
                                type="radio"
                                name="selected-registrant"
                                :value="person.registration_id"
                                :checked="selectedRegistrationId === person.registration_id"
                                @change="selectRegistrant(person.registration_id)"
                            />
                            <div class="card-body">
                                <div class="card-top">
                                    <span class="person-name">{{ person.name }}</span>
                                    <span :class="['badge', 'badge-' + statusTone(person.attendance_status)]">
                                        {{ statusText(person.attendance_status) }}
                                    </span>
                                </div>
                                <div class="person-meta">
                                    <span>{{ $tr('系所／單位：{0}', [person.department ? $tr(person.department.name) : '—']) }}</span>
                                    <span class="person-email">{{ person.email }}</span>
                                    <span v-if="person.attendance_status === 'present' && person.checked_in_at" class="checked-time">
                                        {{ $tr('報到時間：{0}', [formatDateTime(person.checked_in_at)]) }}
                                    </span>
                                </div>
                            </div>
                        </label>
                        <!-- 撤銷誤按報到 (ER-US-G06) -->
                        <div v-if="person.attendance_status === 'present'" class="card-actions">
                            <button
                                class="btn btn-outline btn-danger-outline btn-small undo-btn"
                                type="button"
                                :data-testid="`undo-check-in-${person.registration_id}`"
                                :disabled="Boolean(unavailableReason) || undoingId === person.registration_id || submitting"
                                @click="undoCheckIn(person)"
                            >
                                {{ undoingId === person.registration_id ? $tr('撤銷中…') : $tr('撤銷報到') }}
                            </button>
                        </div>
                    </li>
                </ul>
            </section>
        </template>
    </main>
</template>

<script setup>
    import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
    import { useRoute } from 'vue-router'
    import { request } from '../api'
    import { attendanceLabel, attendanceTone, formatDateTime, formatRange, taipeiDateKey } from '../format'
    import { tr } from '../i18n'

    const POLL_INTERVAL_MS = 5000
    const CLOCK_INTERVAL_MS = 30000

    const route = useRoute()
    const event = ref(null)
    const registrations = ref([])
    const registrationCount = ref(0)
    const checkedInCount = ref(0)

    const query = ref('')
    const activeQuery = ref('')
    const selectedRegistrationId = ref(null)

    const loading = ref(true)
    const searching = ref(false)
    const submitting = ref(false)
    const undoingId = ref(null)
    const loadError = ref('')
    const pollError = ref('')
    const feedback = ref(null)
    const nowMs = ref(Date.now())

    let pollTimer = null
    let clockTimer = null
    let isPolling = false
    let unmounted = false
    let rosterVersion = 0

    const selectedPerson = computed(() =>
        registrations.value.find((item) => item.registration_id === selectedRegistrationId.value) || null,
    )

    const unavailableReason = computed(() => {
        if (!event.value) return ''
        if (event.value.is_cancelled || event.value.status === '已取消') {
            return tr('活動已取消，無法進行報到。')
        }
        const now = new Date(nowMs.value)
        const end = new Date(event.value.end_time)
        if (!Number.isNaN(end.getTime()) && now.getTime() >= end.getTime()) {
            return tr('活動已結束，無法進行報到。')
        }
        const startKey = taipeiDateKey(event.value.start_time)
        const todayKey = taipeiDateKey(now)
        if (startKey && todayKey && startKey !== todayKey) {
            return tr('目前非活動當天，僅能在活動當天且結束前報到。')
        }
        return ''
    })

    const canSubmitCheckIn = computed(() =>
        Boolean(selectedPerson.value) &&
        selectedPerson.value.attendance_status !== 'present' &&
        !unavailableReason.value &&
        !submitting.value &&
        undoingId.value === null,
    )

    function statusText(status) {
        if (status === 'present') return tr('已報到')
        if (status === 'unrecorded') return tr('未報到')
        return attendanceLabel(status)
    }

    function statusTone(status) {
        return attendanceTone(status)
    }

    function formatError(e) {
        if (e?.status === 403 || e?.code === 'UNIT_FORBIDDEN') {
            return tr('你不是這個活動所屬單位的管理者，無法進行報到。')
        }
        if (e?.code === 'CHECK_IN_UNAVAILABLE') {
            return e.message || tr('僅能在活動當天且結束前報到。')
        }
        if (e?.code === 'EVENT_CANCELLED') {
            return e.message || tr('活動已取消，無法進行報到。')
        }
        if (e?.code === 'REGISTRATION_NOT_FOUND') {
            return e.message || tr('找不到該活動的正式報名資料（候補者無法報到）。')
        }
        return e?.message || tr('操作失敗，請稍後再試。')
    }

    // Apply formal roster only; completely ignore waitlist and never auto-select.
    // During background polling (preserveSelection=true), keep the staff's in-progress selection
    // unless that registrant disappeared or was already checked in by another manager.
    function applyRoster(data, { preserveSelection = false } = {}) {
        const previousSelectedId = selectedRegistrationId.value
        registrations.value = Array.isArray(data?.registrations) ? data.registrations : []
        registrationCount.value = typeof data?.registration_count === 'number'
            ? data.registration_count
            : registrations.value.length
        checkedInCount.value = typeof data?.checked_in_count === 'number'
            ? data.checked_in_count
            : registrations.value.filter((item) => item.attendance_status === 'present').length

        if (preserveSelection && previousSelectedId !== null) {
            const match = registrations.value.find((item) => item.registration_id === previousSelectedId)
            selectedRegistrationId.value = match && match.attendance_status !== 'present' ? previousSelectedId : null
        } else {
            selectedRegistrationId.value = null
        }
    }

    function stopPolling() {
        if (pollTimer !== null) {
            clearInterval(pollTimer)
            pollTimer = null
        }
    }

    function startPolling() {
        stopPolling()
        pollTimer = setInterval(pollRoster, POLL_INTERVAL_MS)
    }

    async function fetchRoster(keyword) {
        const trimmed = keyword.trim()
        const path = trimmed
            ? `/events/${route.params.id}/registrations?q=${encodeURIComponent(trimmed)}`
            : `/events/${route.params.id}/registrations`
        return request(path)
    }

    function formatPollStopReason(e) {
        if (e?.status === 401 || ['AUTH_REQUIRED', 'INVALID_TOKEN'].includes(e?.code)) {
            return tr('即時人數更新已停止：登入已逾時或失效，請重新登入或重新整理頁面。')
        }
        if (e?.status === 403 || e?.code === 'UNIT_FORBIDDEN') {
            return tr('即時人數更新已停止：無此活動所屬單位的管理權限，請重新整理頁面。')
        }
        if (e?.status === 404 || e?.code === 'EVENT_NOT_FOUND') {
            return tr('即時人數更新已停止：找不到此活動，請重新整理頁面。')
        }
        return tr('即時人數更新已停止，請重新整理頁面。')
    }

    // Silent background poll for live attendance count & roster sync (ER-US-G05).
    // Captures rosterVersion before fetching so stale responses never overwrite newer search/check-in/undo states.
    async function pollRoster() {
        if (
            unmounted ||
            loading.value ||
            searching.value ||
            submitting.value ||
            undoingId.value !== null ||
            isPolling
        ) {
            return
        }
        isPolling = true
        const pollVersion = rosterVersion
        try {
            const roster = await fetchRoster(activeQuery.value)
            if (!unmounted && pollVersion === rosterVersion) {
                applyRoster(roster, { preserveSelection: true })
            }
        } catch (e) {
            if (
                [401, 403, 404].includes(e?.status) ||
                ['AUTH_REQUIRED', 'INVALID_TOKEN', 'UNIT_FORBIDDEN', 'EVENT_NOT_FOUND'].includes(e?.code)
            ) {
                stopPolling()
                if (!unmounted) {
                    pollError.value = formatPollStopReason(e)
                }
            }
        } finally {
            isPolling = false
        }
    }

    async function load() {
        loading.value = true
        loadError.value = ''
        pollError.value = ''
        selectedRegistrationId.value = null
        rosterVersion += 1
        try {
            const [detail, roster] = await Promise.all([
                request(`/events/${route.params.id}`),
                fetchRoster(''),
            ])
            event.value = detail
            applyRoster(roster)
            if (!unmounted) {
                startPolling()
            }
        } catch (e) {
            loadError.value = formatError(e)
            stopPolling()
        } finally {
            loading.value = false
        }
    }

    async function search() {
        searching.value = true
        feedback.value = null
        selectedRegistrationId.value = null
        const trimmed = query.value.trim()
        const searchVersion = ++rosterVersion
        try {
            const roster = await fetchRoster(trimmed)
            if (!unmounted && searchVersion === rosterVersion) {
                activeQuery.value = trimmed
                applyRoster(roster)
            }
        } catch (e) {
            if (!unmounted && searchVersion === rosterVersion) {
                feedback.value = { ok: false, text: formatError(e) }
            }
        } finally {
            searching.value = false
        }
    }

    async function clearSearch() {
        query.value = ''
        await search()
    }

    function selectRegistrant(registrationId) {
        selectedRegistrationId.value = registrationId
        feedback.value = null
    }

    async function submitCheckIn() {
        const target = selectedPerson.value
        if (!target || target.attendance_status === 'present' || unavailableReason.value || submitting.value) return
        submitting.value = true
        feedback.value = null
        rosterVersion += 1
        try {
            const result = await request(
                `/events/${route.params.id}/registrations/${target.registration_id}/check-in`,
                { method: 'POST' },
            )
            rosterVersion += 1
            if (typeof result?.checked_in_count === 'number') {
                checkedInCount.value = result.checked_in_count
            }
            if (typeof result?.registration_count === 'number') {
                registrationCount.value = result.registration_count
            }
            registrations.value = registrations.value.map((item) =>
                item.registration_id === target.registration_id
                    ? {
                        ...item,
                        attendance_status: result?.attendance_status || 'present',
                        checked_in_at: result?.checked_in_at || item.checked_in_at || new Date(nowMs.value).toISOString(),
                    }
                    : item,
            )
            selectedRegistrationId.value = null
            feedback.value = { ok: true, text: tr('已為「{0}」完成報到。', [target.name]) }
        } catch (e) {
            feedback.value = { ok: false, text: formatError(e) }
        } finally {
            submitting.value = false
        }
    }

    async function undoCheckIn(person) {
        if (!person || unavailableReason.value || undoingId.value !== null || submitting.value) return
        const confirmed = window.confirm(tr('確定要撤銷「{0}（{1}）」的報到狀態嗎？', [person.name, person.email]))
        if (!confirmed) return
        undoingId.value = person.registration_id
        feedback.value = null
        rosterVersion += 1
        try {
            const result = await request(
                `/events/${route.params.id}/registrations/${person.registration_id}/check-in`,
                { method: 'DELETE' },
            )
            rosterVersion += 1
            if (typeof result?.checked_in_count === 'number') {
                checkedInCount.value = result.checked_in_count
            }
            if (typeof result?.registration_count === 'number') {
                registrationCount.value = result.registration_count
            }
            registrations.value = registrations.value.map((item) =>
                item.registration_id === person.registration_id
                    ? {
                        ...item,
                        attendance_status: result?.attendance_status || 'unrecorded',
                        checked_in_at: null,
                    }
                    : item,
            )
            if (selectedRegistrationId.value === person.registration_id) {
                selectedRegistrationId.value = null
            }
            feedback.value = { ok: true, text: tr('已撤銷「{0}」的報到狀態。', [person.name]) }
        } catch (e) {
            feedback.value = { ok: false, text: formatError(e) }
        } finally {
            undoingId.value = null
        }
    }

    onMounted(() => {
        nowMs.value = Date.now()
        clockTimer = setInterval(() => {
            nowMs.value = Date.now()
        }, CLOCK_INTERVAL_MS)
        load()
    })
    onBeforeUnmount(() => {
        unmounted = true
        stopPolling()
        if (clockTimer !== null) {
            clearInterval(clockTimer)
            clockTimer = null
        }
    })
</script>

<style scoped>
    .checkin-page {
        max-width: 680px;
    }
    .top-nav {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: 8px 16px;
        margin-bottom: 12px;
    }
    .back-link {
        text-decoration: none;
        font-weight: 600;
    }
    .summary-panel {
        display: grid;
        gap: 12px;
        padding: 16px;
        margin-bottom: 14px;
    }
    .summary-head h1 {
        margin: 0 0 6px;
        font-size: 1.3rem;
        overflow-wrap: anywhere;
    }
    .meta {
        margin: 2px 0;
        font-size: 0.92rem;
        overflow-wrap: anywhere;
    }
    .count-box {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 6px 12px;
        padding: 12px 14px;
        border-radius: 8px;
        background: var(--info-bg);
        color: var(--info);
    }
    .count-label {
        font-size: 0.9rem;
        font-weight: 600;
    }
    .count-value {
        font-size: 1.15rem;
    }
    .alert-warn {
        color: var(--warn);
        background: var(--warn-bg);
    }
    .search-panel {
        padding: 16px;
        margin-bottom: 14px;
    }
    .search-label {
        display: block;
        font-weight: 700;
        margin-bottom: 8px;
    }
    .search-row {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
    }
    .search-row input {
        flex: 1 1 200px;
        min-width: 0;
        min-height: 44px;
        padding: 10px 12px;
        border: 1px solid var(--border);
        border-radius: 6px;
        background: #fff;
        color: var(--text);
    }
    .search-row .btn {
        min-height: 44px;
    }
    .hint {
        margin: 8px 0 0;
        font-size: 0.85rem;
    }
    .action-bar {
        display: grid;
        gap: 12px;
        padding: 16px;
        margin-bottom: 16px;
    }
    .selection-summary {
        display: flex;
        flex-direction: column;
        gap: 2px;
        min-width: 0;
    }
    .selection-label {
        font-size: 0.82rem;
        font-weight: 600;
        color: var(--brand);
    }
    .selection-name {
        font-size: 1.05rem;
        overflow-wrap: anywhere;
    }
    .selection-detail {
        font-size: 0.9rem;
        overflow-wrap: anywhere;
    }
    .list-head {
        display: flex;
        flex-wrap: wrap;
        align-items: baseline;
        justify-content: space-between;
        gap: 6px 12px;
        margin-bottom: 10px;
    }
    .list-head h2 {
        margin: 0;
        font-size: 1.05rem;
    }
    .small {
        font-size: 0.88rem;
    }
    .card-list {
        list-style: none;
        padding: 0;
        margin: 0;
        display: grid;
        gap: 10px;
    }
    .registrant-card {
        display: grid;
        gap: 10px;
        padding: 14px;
        min-height: 68px;
        background: var(--surface);
        border: 2px solid var(--border);
        border-radius: 10px;
        transition: border-color 0.15s ease, background-color 0.15s ease;
    }
    .card-select {
        display: flex;
        align-items: flex-start;
        gap: 12px;
        cursor: pointer;
    }
    .card-select input[type='radio'] {
        flex: 0 0 auto;
        width: 20px;
        height: 20px;
        margin: 3px 0 0;
        accent-color: var(--brand);
    }
    .registrant-card.selected {
        border-color: var(--brand);
        background: var(--info-bg);
    }
    .registrant-card.checked {
        background: #f8fbf9;
    }
    .registrant-card.checked.selected {
        background: var(--info-bg);
    }
    .card-actions {
        display: flex;
        justify-content: flex-end;
        padding-top: 8px;
        border-top: 1px solid var(--border);
    }
    .btn-danger-outline {
        border-color: var(--danger);
        color: var(--danger);
    }
    .btn-danger-outline:hover:not(:disabled) {
        background: var(--danger-bg);
    }
    .undo-btn {
        min-height: 44px;
        padding: 8px 14px;
    }
    .card-body {
        flex: 1 1 auto;
        min-width: 0;
        display: grid;
        gap: 6px;
    }
    .card-top {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: space-between;
        gap: 6px 10px;
    }
    .person-name {
        font-size: 1.05rem;
        font-weight: 700;
        overflow-wrap: anywhere;
    }
    .person-meta {
        display: grid;
        gap: 2px;
        font-size: 0.9rem;
        color: var(--muted);
        overflow-wrap: anywhere;
    }
    .person-email {
        word-break: break-all;
    }
    .checked-time {
        color: var(--ok);
        font-size: 0.85rem;
    }
    .empty {
        padding: 28px 0;
        text-align: center;
    }
</style>
