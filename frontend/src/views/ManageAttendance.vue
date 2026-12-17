<template>
    <main class="page">
        <div class="top-nav">
            <router-link to="/manage" class="back-link">{{ $t('m_b6f39fd9162f') }}</router-link>
            <router-link :to="`/manage/events/${route.params.id}/registrations`" class="back-link">{{ $tr('報名名單') }}</router-link>
        </div>

        <p v-if="loading" class="muted">{{ $t('m_c38b87dd6ecf') }}</p>
        <p v-else-if="loadError" class="alert alert-error" role="alert">{{ loadError }}</p>

        <!-- 活動結束後 7 天內修正出席狀態，逾期自動切換為唯讀 (ER-US-H01) -->
        <template v-else>
            <div class="page-head">
                <div>
                    <h1>{{ $tr('出席名單：{0}', [event.name]) }}</h1>
                    <p class="muted meta">{{ formatRange(event.start_time, event.end_time) }}</p>
                </div>
                <div class="stats" aria-live="polite">
                    <span class="badge badge-ok">{{ $tr('出席 {0}', [presentCount]) }}</span>
                    <span class="badge badge-danger">{{ $tr('缺席 {0}', [absentCount]) }}</span>
                    <span class="badge badge-info">{{ $tr('正式 {0}', [registrationCount]) }}</span>
                </div>
            </div>

            <p v-if="isCancelled" class="alert alert-error" role="status">{{ $tr('活動已取消，無法修正出席狀態。') }}</p>
            <p v-else-if="lockReason === 'forbidden'" class="alert alert-error" role="status">
                {{ $tr('你不是這個活動所屬單位的管理者，已切換為唯讀狀態，無法修改。') }}
            </p>
            <p v-else-if="lockReason === 'closed'" class="alert alert-warn" role="status">
                {{ $tr('目前不在可修正出席的時間範圍內（僅限活動結束後 7 天內），已切換為唯讀狀態。') }}
            </p>
            <p v-else-if="isNotEnded" class="alert alert-info" role="status">
                {{ $tr('活動尚未結束，請於活動結束後 7 天內再進行出席狀態修正。') }}
            </p>
            <p v-else-if="isExpired" class="alert alert-warn" role="status">
                {{ $tr('已超過活動結束後 7 天修正期限，目前為唯讀狀態，無法修改。') }}
            </p>
            <p v-else class="alert alert-info" role="status">
                {{ $tr('可於 {0} 前修正出席狀態（僅提供「出席」與「缺席」切換）。', [formatDateTime(deadlineIso)]) }}
            </p>

            <p
                v-if="feedback"
                :class="['alert', feedback.ok ? 'alert-ok' : 'alert-error']"
                :role="feedback.ok ? 'status' : 'alert'"
            >
                {{ feedback.text }}
            </p>

            <p v-if="registrations.length === 0" class="muted empty">{{ $tr('本活動沒有正式報名者。') }}</p>
            <div v-else class="table-wrap">
                <table class="table">
                    <thead>
                        <tr>
                            <th>#</th>
                            <th>{{ $t('m_be4c2616b177') }}</th>
                            <th>{{ $t('m_ea41e30f72ec') }}</th>
                            <th>Email</th>
                            <th>{{ $t('m_039f46c2f357') }}</th>
                            <th v-if="canEdit">{{ $tr('修正出席') }}</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr v-for="(person, index) in registrations" :key="person.registration_id">
                            <td>{{ index + 1 }}</td>
                            <td>{{ person.name }}</td>
                            <td>{{ person.department ? $tr(person.department.name) : '—' }}</td>
                            <td>{{ person.email }}</td>
                            <td>
                                <span :class="['badge', 'badge-' + attendanceTone(person.attendance_status)]">
                                    {{ attendanceLabel(person.attendance_status) }}
                                </span>
                            </td>
                            <td v-if="canEdit">
                                <div class="ops">
                                    <button
                                        :class="['btn', 'btn-small', person.attendance_status === 'present' ? '' : 'btn-outline']"
                                        type="button"
                                        :data-testid="`mark-present-${person.registration_id}`"
                                        :disabled="busyId !== null || person.attendance_status === 'present'"
                                        @click="updateStatus(person, 'present')"
                                    >
                                        {{ busyId === person.registration_id ? $tr('更新中…') : $tr('出席') }}
                                    </button>
                                    <button
                                        :class="['btn', 'btn-small', person.attendance_status === 'absent' ? 'btn-danger' : 'btn-outline btn-danger-outline']"
                                        type="button"
                                        :data-testid="`mark-absent-${person.registration_id}`"
                                        :disabled="busyId !== null || person.attendance_status === 'absent'"
                                        @click="updateStatus(person, 'absent')"
                                    >
                                        {{ busyId === person.registration_id ? $tr('更新中…') : $tr('缺席') }}
                                    </button>
                                </div>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </template>
    </main>
</template>

<script setup>
    import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
    import { useRoute } from 'vue-router'
    import { request } from '../api'
    import { attendanceLabel, attendanceTone, formatDateTime, formatRange } from '../format'
    import { tr } from '../i18n'

    const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000
    const CLOCK_INTERVAL_MS = 30000

    const route = useRoute()
    const event = ref(null)
    const registrations = ref([])
    const registrationCount = ref(0)
    const checkedInCount = ref(0)
    const loading = ref(true)
    const loadError = ref('')
    const feedback = ref(null)
    const busyId = ref(null)
    const lockReason = ref('')
    const nowMs = ref(Date.now())
    let clockTimer = null

    const endsAtMs = computed(() => (event.value ? new Date(event.value.end_time).getTime() : Number.NaN))
    const deadlineMs = computed(() => (Number.isNaN(endsAtMs.value) ? Number.NaN : endsAtMs.value + SEVEN_DAYS_MS))
    const deadlineIso = computed(() => (Number.isNaN(deadlineMs.value) ? '' : new Date(deadlineMs.value).toISOString()))

    const isCancelled = computed(() => Boolean(event.value?.is_cancelled || event.value?.status === '已取消'))
    const isNotEnded = computed(() => !Number.isNaN(endsAtMs.value) && nowMs.value < endsAtMs.value)
    const isExpired = computed(
        () => !Number.isNaN(deadlineMs.value) && nowMs.value >= deadlineMs.value,
    )
    const canEdit = computed(
        () => Boolean(event.value) && !isCancelled.value && !lockReason.value && !isNotEnded.value && !isExpired.value,
    )

    const presentCount = computed(() => checkedInCount.value)
    const absentCount = computed(
        () => registrations.value.filter((item) => item.attendance_status === 'absent').length,
    )

    function formatError(e) {
        if (e?.status === 403 || e?.code === 'UNIT_FORBIDDEN') {
            return tr('你不是這個活動所屬單位的管理者，無法查看或修正出席名單。')
        }
        if (e?.code === 'ATTENDANCE_CORRECTION_CLOSED') {
            return e.message || tr('目前不在可修正出席的時間範圍內（僅限活動結束後 7 天內），已切換為唯讀狀態。')
        }
        return e?.message || tr('操作失敗，請稍後再試。')
    }

    async function load() {
        loading.value = true
        loadError.value = ''
        try {
            const [detail, roster] = await Promise.all([
                request(`/events/${route.params.id}`),
                request(`/events/${route.params.id}/registrations`),
            ])
            event.value = detail
            registrations.value = Array.isArray(roster?.registrations) ? roster.registrations : []
            registrationCount.value = typeof roster?.registration_count === 'number'
                ? roster.registration_count
                : registrations.value.length
            checkedInCount.value = typeof roster?.checked_in_count === 'number'
                ? roster.checked_in_count
                : registrations.value.filter((item) => item.attendance_status === 'present').length
        } catch (e) {
            loadError.value = formatError(e)
        } finally {
            loading.value = false
        }
    }

    async function updateStatus(person, status) {
        if (!canEdit.value || busyId.value !== null || person.attendance_status === status) return
        if (status !== 'present' && status !== 'absent') return
        busyId.value = person.registration_id
        feedback.value = null
        try {
            const result = await request(
                `/events/${route.params.id}/registrations/${person.registration_id}/attendance`,
                { method: 'PATCH', body: { status } },
            )
            const nextStatus = result?.attendance_status || status
            registrations.value = registrations.value.map((item) =>
                item.registration_id === person.registration_id
                    ? { ...item, attendance_status: nextStatus }
                    : item,
            )
            if (typeof result?.checked_in_count === 'number') {
                checkedInCount.value = result.checked_in_count
            } else {
                checkedInCount.value = registrations.value.filter((item) => item.attendance_status === 'present').length
            }
            if (typeof result?.registration_count === 'number') {
                registrationCount.value = result.registration_count
            }
            feedback.value = {
                ok: true,
                text: tr('已將「{0}」的出席狀態更新為「{1}」。', [person.name, attendanceLabel(nextStatus)]),
            }
        } catch (e) {
            if (e?.code === 'ATTENDANCE_CORRECTION_CLOSED') {
                lockReason.value = 'closed'
            } else if (e?.status === 403 || e?.code === 'UNIT_FORBIDDEN') {
                lockReason.value = 'forbidden'
            }
            feedback.value = { ok: false, text: formatError(e) }
        } finally {
            busyId.value = null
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
        if (clockTimer !== null) {
            clearInterval(clockTimer)
            clockTimer = null
        }
    })
</script>

<style scoped>
    .top-nav {
        display: flex;
        flex-wrap: wrap;
        justify-content: space-between;
        gap: 8px 16px;
        margin-bottom: 16px;
    }
    .back-link {
        text-decoration: none;
        font-weight: 600;
    }
    .meta {
        margin: 4px 0 0;
        font-size: 0.92rem;
    }
    .stats {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
    }
    .alert-warn {
        color: var(--warn);
        background: var(--warn-bg);
    }
    .ops {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
    }
    .btn-danger-outline {
        border-color: var(--danger);
        color: var(--danger);
    }
    .btn-danger-outline:hover:not(:disabled) {
        background: var(--danger-bg);
    }
    .empty {
        padding: 32px 0;
        text-align: center;
    }
</style>
