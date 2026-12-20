<template>
    <main class="page">
        <router-link to="/manage" class="back-link">{{ $t('m_b6f39fd9162f') }}</router-link>
        <p v-if="loading" class="muted">{{ $t('m_c38b87dd6ecf') }}</p>
        <p v-else-if="error" class="alert alert-error">{{ $tr(error) }}</p>
        <!-- 正式報名名單，依報名時間排序；只有活動所屬單位的管理者能查看 (ER-US-G01) -->
        <template v-else>
            <div class="page-head">
                <h1>{{ $tr('報名名單：{0}', [event.name]) }}</h1>
                <div class="head-actions">
                    <span class="badge badge-info">{{ $tr('正式報名 {0}', [capacityText(event)]) }}</span>
                    <router-link
                        v-if="!['已結束', '已取消'].includes(event.status)"
                        class="btn btn-small"
                        :to="`/manage/events/${route.params.id}/check-in`"
                    >
                        {{ $t('m_1d117e9eea3f') }}
                    </router-link>
                    <router-link
                        v-if="event.status === '已結束'"
                        class="btn btn-small"
                        :to="`/manage/events/${route.params.id}/attendance`"
                    >
                        {{ $t('m_e60bdd7119c2') }}
                    </router-link>
                    <button
                        class="btn btn-outline btn-small"
                        type="button"
                        data-testid="export-csv"
                        :disabled="exporting"
                        @click="exportCsv"
                    >
                        {{ exporting ? $tr('匯出中…') : $tr('匯出正式名單 CSV') }}
                    </button>
                </div>
            </div>
            <p class="muted">{{ $tr('名單含個人資料，僅供辦理本活動使用。') }}</p>
            <p v-if="exportError" class="alert alert-error" role="alert">{{ exportError }}</p>
            <p v-else-if="exportSuccess" class="alert alert-ok" role="status">{{ exportSuccess }}</p>
            <p v-if="roster.registrations.length === 0" class="muted empty">{{ $tr('目前還沒有人報名。') }}</p>
            <p v-if="roster.waitlist?.length" class="badge badge-warn">{{ $tr('候補 {0} 人', [roster.waitlist.length]) }}</p>
            <div v-if="roster.registrations.length" class="table-wrap">
                <table class="table">
                    <thead>
                        <tr><th>#</th><th>{{ $t('m_be4c2616b177') }}</th><th>Email</th><th>{{ $t('m_41ffd283547a') }}</th><th>{{ $t('m_ea41e30f72ec') }}</th><th>{{ $t('m_e5709b804ec9') }}</th><th>{{ $tr('報名時間') }}</th><th>{{ $t('m_f3ea6d345e2a') }}</th></tr>
                    </thead>
                    <tbody>
                        <tr v-for="(person, index) in roster.registrations" :key="person.registration_id">
                            <td>{{ index + 1 }}</td>
                            <td>{{ person.name }}</td>
                            <td>{{ person.email }}</td>
                            <td>{{ $tr(IDENTITY_LABELS[person.identity]) || '—' }}</td>
                            <td>{{ person.department ? $tr(person.department.name) : '—' }}</td>
                            <td>{{ person.grade || '—' }}</td>
                            <td>{{ formatDateTime(person.registered_at) }}</td>
                            <td><button class="btn btn-danger btn-small" type="button" @click="beginRemove(person, 'registered')">{{ $tr('移出') }}</button></td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <section v-if="roster.waitlist?.length" class="waitlist-section">
                <h2>{{ $tr('候補名單') }}</h2>
                <div class="table-wrap">
                    <table class="table">
                        <thead><tr><th>{{ $tr('順位') }}</th><th>{{ $t('m_be4c2616b177') }}</th><th>Email</th><th>{{ $t('m_41ffd283547a') }}</th><th>{{ $t('m_ea41e30f72ec') }}</th><th>{{ $t('m_e5709b804ec9') }}</th><th>{{ $tr('候補時間') }}</th><th>{{ $t('m_f3ea6d345e2a') }}</th></tr></thead>
                        <tbody>
                            <tr v-for="(person, index) in roster.waitlist" :key="person.registration_id">
                                <td>{{ person.waitlist_position ?? index + 1 }}</td>
                                <td>{{ person.name }}</td><td>{{ person.email }}</td>
                                <td>{{ $tr(IDENTITY_LABELS[person.identity]) || '—' }}</td>
                                <td>{{ $tr(person.department?.name) || '—' }}</td><td>{{ person.grade || '—' }}</td>
                                <td>{{ formatDateTime(person.waitlisted_at || person.registered_at) }}</td>
                                <td><button class="btn btn-danger btn-small" type="button" @click="beginRemove(person, 'waitlisted')">{{ $tr('移出') }}</button></td>
                            </tr>
                        </tbody>
                    </table>
                </div>
            </section>
            <div v-if="removeTarget" class="dialog-backdrop" role="presentation">
                <section class="panel remove-dialog" role="dialog" aria-modal="true" aria-labelledby="remove-title">
                    <h2 id="remove-title">{{ $tr('移出名單') }}</h2>
                    <p>{{ $tr('即將移出：') }}<strong>{{ removeTarget.person.name }}</strong>（{{ removeTarget.type === 'waitlisted' ? $tr('候補名單') : $tr('正式報名名單') }}）</p>
                    <label class="field">{{ $tr('移出原因') }}
                        <textarea v-model="removeReason" rows="3" :placeholder="$tr('請填寫移出原因')"></textarea>
                    </label>
                    <p v-if="removeError" class="alert alert-error">{{ removeError }}</p>
                    <div class="dialog-actions">
                        <button class="btn btn-outline" type="button" :disabled="removing" @click="removeTarget = null">{{ $t('m_11d024154013') }}</button>
                        <button class="btn btn-danger" type="button" :disabled="removing || !removeReason.trim()" @click="confirmRemove">
                            {{ removing ? $tr('處理中…') : $tr('確認移出') }}
                        </button>
                    </div>
                </section>
            </div>
        </template>
    </main>
</template>

<script setup>
    import { onMounted, ref } from 'vue'
    import { useRoute } from 'vue-router'
    import { download, request } from '../api'
    import { IDENTITY_LABELS, capacityText, formatDateTime } from '../format'
    import { tr } from '../i18n'

    const route = useRoute()
    const event = ref(null)
    const roster = ref(null)
    const loading = ref(true)
    const error = ref('')
    const exporting = ref(false)
    const exportError = ref('')
    const exportSuccess = ref('')
    const removeTarget = ref(null)
    const removeReason = ref('')
    const removeError = ref('')
    const removing = ref(false)

    // Export formal roster CSV via download() so the backend's UTF-8 BOM is preserved intact (ER-US-G02).
    async function exportCsv() {
        if (exporting.value) return
        exporting.value = true
        exportError.value = ''
        exportSuccess.value = ''
        try {
            await download(
                `/events/${route.params.id}/registrations.csv`,
                `event-${route.params.id}-registrations.csv`,
            )
            exportSuccess.value = tr('已開始下載正式名單 CSV。')
        } catch (e) {
            exportError.value =
                e?.status === 403 || e?.code === 'UNIT_FORBIDDEN'
                    ? tr('你不是這個活動所屬單位的管理者，無法匯出名單。')
                    : e?.message || tr('匯出失敗，請稍後再試。')
        } finally {
            exporting.value = false
        }
    }

    function beginRemove(person, type) {
        removeTarget.value = { person, type }
        removeReason.value = ''
        removeError.value = ''
    }

    async function confirmRemove() {
        if (!removeTarget.value || !removeReason.value.trim() || removing.value) return
        const { person, type } = removeTarget.value
        if (!window.confirm(tr('確定要將「{0}」移出{1}名單嗎？此操作無法直接復原。', [person.name, type === 'waitlisted' ? tr('候補') : tr('報名')]))) return
        removing.value = true
        removeError.value = ''
        try {
            const path = `/events/${route.params.id}/registrations/${person.registration_id}/remove`
            await request(path, { method: 'POST', body: { reason: removeReason.value.trim(), confirmed: true } })
            removeTarget.value = null
            await loadRoster()
        } catch (e) {
            removeError.value = e.message || tr('移出失敗，請稍後再試。')
        } finally {
            removing.value = false
        }
    }

    async function loadRoster() {
        const [detail, list] = await Promise.all([
            request(`/events/${route.params.id}`),
            request(`/events/${route.params.id}/registrations`),
        ])
        event.value = detail
        roster.value = list
    }

    onMounted(async () => {
        try {
            await loadRoster()
        } catch (e) {
            error.value = e.status === 403 ? tr('你不是這個活動所屬單位的管理者，無法查看名單。') : e.message
        } finally {
            loading.value = false
        }
    })
</script>

<style scoped>
    .back-link {
        display: inline-block;
        margin-bottom: 16px;
        text-decoration: none;
        font-weight: 600;
    }
    .head-actions {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px;
    }
    .empty {
        padding: 32px 0;
        text-align: center;
    }
</style>

<style scoped>
.waitlist-section { margin-top: 28px; }
.dialog-backdrop { position: fixed; inset: 0; z-index: 300; display: flex; align-items: center; justify-content: center; padding: 16px; background: rgba(15,23,42,.55); }
.remove-dialog { width: min(100%, 480px); }
.remove-dialog h2 { margin-top: 0; }
.remove-dialog textarea { width: 100%; min-height: 90px; padding: 10px; border: 1px solid var(--border); border-radius: 6px; }
.dialog-actions { display: flex; justify-content: flex-end; gap: 8px; }
</style>
