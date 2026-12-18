<template>
    <main class="page">
        <h1>{{ $t('m_e9ad5b6338cf') }}</h1>
        <div class="tabs" role="tablist">
            <button role="tab" :aria-selected="tab === 'upcoming'" :class="{ active: tab === 'upcoming' }" @click="tab = 'upcoming'">
                {{ $t('m_0048adfe6316') }}
            </button>
            <button role="tab" :aria-selected="tab === 'history'" :class="{ active: tab === 'history' }" @click="tab = 'history'">
                {{ $t('m_8500a4a29497') }}
            </button>
            <button role="tab" :aria-selected="tab === 'follows'" :class="{ active: tab === 'follows' }" data-testid="follows-tab" @click="showFollows">
                {{ $tr('關注的活動') }}
            </button>
        </div>

        <p v-if="loading" class="muted">{{ $t('m_c38b87dd6ecf') }}</p>
        <p v-else-if="error" class="alert alert-error">{{ $tr(error) }}</p>

        <!-- 已報名、尚未結束的活動，依開始時間排序 (ER-US-E01) -->
        <section v-else-if="tab === 'upcoming'">
            <p v-if="message" :class="['alert', message.ok ? 'alert-ok' : 'alert-error']" role="status">{{ $tr(message.text) }}</p>
            <p v-if="upcoming.length === 0" class="muted empty">{{ $tr('目前沒有即將參加的活動。') }}<router-link to="/">{{ $tr('去看看有哪些活動') }}</router-link></p>
            <ul v-else class="list">
                <li v-for="event in upcoming" :key="event.id" class="panel row">
                    <div class="info">
                        <span :class="['badge', 'badge-' + (STATUS_TONE[event.status] || 'muted')]">{{ $tr(event.status) }}</span>
                        <router-link :to="`/events/${event.id}`" class="name">{{ event.name }}</router-link>
                        <p class="muted">📅 {{ formatRange(event.start_time, event.end_time) }}</p>
                        <p class="muted">📍 {{ event.location }}　🏫 {{ $tr(event.unit.name) }}</p>
                        <p class="muted">{{ $tr('取消期限：{0} 前', [formatDateTime(event.registration_deadline)]) }}</p>
                    </div>
                    <div class="actions">
                        <span :class="['badge', event.my_registration_status === '未遞補' ? 'badge-muted' : (isWaitlisted(event) ? 'badge-warn' : (event.cancellation_request?.status === 'pending' ? 'badge-warn' : 'badge-ok'))]">
                            {{ event.my_registration_status === '未遞補' ? $tr('未遞補') : (isWaitlisted(event) ? waitlistLabel(event) : (event.cancellation_request?.status === 'pending' ? $tr('取消申請審核中') : $tr('已報名'))) }}
                        </span>
                        <button v-if="isWaitlisted(event)" class="btn btn-outline" :disabled="busyId === event.id" @click="cancelWaitlist(event)">
                            {{ busyId === event.id ? $tr('取消中…') : $tr('取消候補') }}
                        </button>
                        <p v-if="event.cancellation_request?.status === 'pending'" class="muted small pending-note">
                            {{ $tr('預計自動核准：{0}', [formatDateTime(event.cancellation_request.auto_approve_at)]) }}
                        </p>
                        <!-- 截止前可取消，需二次確認 (ER-US-E02) -->
                        <button v-if="event.can_cancel_registration" class="btn btn-outline" :disabled="busyId === event.id" @click="cancel(event)">
                            {{ busyId === event.id ? $tr('取消中…') : $tr('取消報名') }}
                        </button>
                        <router-link v-else-if="event.can_request_cancellation" class="btn btn-outline" :to="`/events/${event.id}/cancellation-request`">
                            {{ $t('m_a74e5f92e89e') }}
                        </router-link>
                        <span v-else-if="event.cancellation_request?.status !== 'pending'" class="muted small">{{ $tr('已截止，無法取消') }}</span>
                    </div>
                </li>
            </ul>
        </section>

        <!-- 我關注的活動，可在此取消關注 (ER-US-B15) -->
        <section v-else-if="tab === 'follows'">
            <p v-if="followMessage" :class="['alert', followMessage.ok ? 'alert-ok' : 'alert-error']" role="status">{{ followMessage.text }}</p>
            <p v-if="follows.length === 0" class="muted empty">{{ $tr('目前沒有關注的活動。') }}<router-link to="/">{{ $tr('去看看有哪些活動') }}</router-link></p>
            <ul v-else class="list">
                <li v-for="event in follows" :key="event.id" class="panel row" data-testid="followed-event">
                    <div class="info">
                        <span :class="['badge', 'badge-' + (STATUS_TONE[event.status] || 'muted')]">{{ $tr(event.status) }}</span>
                        <router-link :to="`/events/${event.id}`" class="name">{{ event.name }}</router-link>
                        <p class="muted">📅 {{ formatRange(event.start_time, event.end_time) }}</p>
                        <p class="muted">📍 {{ event.location }}　🏫 {{ $tr(event.unit.name) }}</p>
                        <p class="muted">{{ $tr('報名開始：{0}', [formatDateTime(event.registration_start)]) }}</p>
                    </div>
                    <div class="actions">
                        <button class="btn btn-outline" :disabled="busyId === event.id" data-testid="unfollow" @click="unfollow(event)">
                            {{ busyId === event.id ? $tr('取消中…') : $tr('取消關注') }}
                        </button>
                    </div>
                </li>
            </ul>
        </section>

        <!-- 已結束的活動與出席狀態 (ER-US-H03) -->
        <section v-else>
            <p v-if="history.length === 0" class="muted empty">{{ $tr('還沒有參加過的活動。') }}</p>
            <div v-else class="table-wrap">
                <table class="table">
                    <thead>
                        <tr><th>{{ $t('m_47e6c61bb442') }}</th><th>{{ $t('m_b6fed9af8313') }}</th><th>{{ $t('m_7c32aa450283') }}</th><th>{{ $t('m_039f46c2f357') }}</th></tr>
                    </thead>
                    <tbody>
                        <tr v-for="event in history" :key="event.id">
                            <td><router-link :to="`/events/${event.id}`">{{ event.name }}</router-link></td>
                            <td>{{ formatDateTime(event.start_time) }}</td>
                            <td>{{ $tr(event.unit.name) }}</td>
                            <td>
                                <span :class="['badge', 'badge-' + attendanceTone(event.attendance_status)]">
                                    {{ attendanceLabel(event.attendance_status) }}
                                </span>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <p class="muted small">{{ $tr('未使用報到功能的活動，出席狀態顯示「未記錄」。') }}</p>
        </section>
    </main>
</template>

<script setup>
    import { onMounted, ref } from 'vue'
    import { request } from '../api'
    import { STATUS_TONE, attendanceLabel, attendanceTone, formatDateTime, formatRange } from '../format'
    import { tr } from '../i18n'

    const tab = ref('upcoming')
    const upcoming = ref([])
    const history = ref([])
    const loading = ref(true)
    const error = ref('')
    const message = ref(null)
    const busyId = ref(null)

    async function load() {
        error.value = ''
        try {
            const [mine, past] = await Promise.all([request('/me/events'), request('/me/events/history')])
            upcoming.value = mine
            history.value = past
        } catch (e) {
            error.value = e.message
        } finally {
            loading.value = false
        }
    }

    function isWaitlisted(event) {
        const status = event.my_registration_status || event.registration_status || event.status_for_user || ''
        return status === 'waitlisted' || status === '候補中' || status === '候補' || status.startsWith('候補第 ')
    }

    function waitlistLabel(event) {
        const position = event.waitlist_position ?? event.my_waitlist_position
        return position ? tr('候補第 {0} 位', [position]) : tr('候補中')
    }

    async function cancelWaitlist(event) {
        if (!window.confirm(tr('確定要取消「{0}」的候補資格嗎？', [event.name]))) return
        busyId.value = event.id
        message.value = null
        try {
            await request(`/events/${event.id}/registrations/me`, { method: 'DELETE' })
            message.value = { ok: true, text: tr('已取消「{0}」的候補。', [event.name]) }
            await load()
        } catch (e) {
            message.value = { ok: false, text: tr('取消候補失敗：{0}', [e.message]) }
        } finally {
            busyId.value = null
        }
    }

    async function cancel(event) {
        if (!window.confirm(tr('確定要取消報名「{0}」嗎？取消後名額會立即釋出。', [event.name]))) return
        busyId.value = event.id
        message.value = null
        try {
            await request(`/events/${event.id}/registrations/me`, { method: 'DELETE' })
            message.value = { ok: true, text: tr('已取消「{0}」的報名。報名截止前仍可再次報名。', [event.name]) }
            await load()
        } catch (e) {
            message.value = { ok: false, text: tr('取消失敗：{0}', [e.message]) }
        } finally {
            busyId.value = null
        }
    }

    // Followed events load when the tab is first opened (GET /me/follows).
    const follows = ref([])
    const followMessage = ref(null)
    let followsLoaded = false

    async function showFollows() {
        tab.value = 'follows'
        if (followsLoaded) return
        loading.value = true
        error.value = ''
        try {
            follows.value = await request('/me/follows')
            followsLoaded = true
        } catch (e) {
            error.value = e.message
        } finally {
            loading.value = false
        }
    }

    async function unfollow(event) {
        busyId.value = event.id
        followMessage.value = null
        try {
            await request(`/events/${event.id}/follow`, { method: 'DELETE' })
            follows.value = follows.value.filter((item) => item.id !== event.id)
            followMessage.value = { ok: true, text: tr('已取消關注「{0}」。', [event.name]) }
        } catch (e) {
            followMessage.value = { ok: false, text: tr('取消關注失敗：{0}', [e.message]) }
        } finally {
            busyId.value = null
        }
    }

    onMounted(load)
</script>

<style scoped>
    h1 {
        margin-top: 0;
    }
    .list {
        list-style: none;
        padding: 0;
        margin: 0;
        display: grid;
        gap: 12px;
    }
    .row {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: 12px;
        padding: 16px 20px;
    }
    .info {
        min-width: 0;
        flex: 1 1 280px;
    }
    .info p {
        margin: 2px 0;
        overflow-wrap: anywhere;
    }
    .name {
        display: block;
        font-size: 1.1rem;
        font-weight: 700;
        margin: 6px 0;
        overflow-wrap: anywhere;
    }
    .actions {
        display: flex;
        flex-direction: column;
        align-items: flex-end;
        justify-content: center;
        gap: 8px;
    }
    .small {
        font-size: 0.88rem;
    }
    .pending-note {
        margin: 0;
        text-align: right;
    }
    .empty {
        padding: 32px 0;
        text-align: center;
    }
</style>
