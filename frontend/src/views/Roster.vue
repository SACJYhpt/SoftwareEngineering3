<template>
    <main class="page">
        <router-link to="/manage" class="back-link">← 返回活動管理</router-link>
        <p v-if="loading" class="muted">載入中…</p>
        <p v-else-if="error" class="alert alert-error">{{ error }}</p>
        <!-- 正式報名名單，依報名時間排序；只有活動所屬單位的管理者能查看 (ER-US-G01) -->
        <template v-else>
            <div class="page-head">
                <h1>報名名單：{{ event.name }}</h1>
                <div class="head-actions">
                    <span class="badge badge-info">正式報名 {{ capacityText(event) }}</span>
                    <router-link
                        v-if="!['已結束', '已取消'].includes(event.status)"
                        class="btn btn-small"
                        :to="`/manage/events/${route.params.id}/check-in`"
                    >
                        報到
                    </router-link>
                    <router-link
                        v-if="event.status === '已結束'"
                        class="btn btn-small"
                        :to="`/manage/events/${route.params.id}/attendance`"
                    >
                        出席名單
                    </router-link>
                    <button
                        class="btn btn-outline btn-small"
                        type="button"
                        data-testid="export-csv"
                        :disabled="exporting"
                        @click="exportCsv"
                    >
                        {{ exporting ? '匯出中…' : '匯出正式名單 CSV' }}
                    </button>
                </div>
            </div>
            <p class="muted">名單含個人資料，僅供辦理本活動使用。</p>
            <p v-if="exportError" class="alert alert-error" role="alert">{{ exportError }}</p>
            <p v-else-if="exportSuccess" class="alert alert-ok" role="status">{{ exportSuccess }}</p>
            <p v-if="roster.registrations.length === 0" class="muted empty">目前還沒有人報名。</p>
            <div v-else class="table-wrap">
                <table class="table">
                    <thead>
                        <tr><th>#</th><th>姓名</th><th>Email</th><th>身分別</th><th>系所／單位</th><th>年級</th><th>報名時間</th></tr>
                    </thead>
                    <tbody>
                        <tr v-for="(person, index) in roster.registrations" :key="person.registration_id">
                            <td>{{ index + 1 }}</td>
                            <td>{{ person.name }}</td>
                            <td>{{ person.email }}</td>
                            <td>{{ IDENTITY_LABELS[person.identity] || '—' }}</td>
                            <td>{{ person.department ? person.department.name : '—' }}</td>
                            <td>{{ person.grade || '—' }}</td>
                            <td>{{ formatDateTime(person.registered_at) }}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </template>
    </main>
</template>

<script setup>
    import { onMounted, ref } from 'vue'
    import { useRoute } from 'vue-router'
    import { download, request } from '../api'
    import { IDENTITY_LABELS, capacityText, formatDateTime } from '../format'

    const route = useRoute()
    const event = ref(null)
    const roster = ref(null)
    const loading = ref(true)
    const error = ref('')
    const exporting = ref(false)
    const exportError = ref('')
    const exportSuccess = ref('')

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
            exportSuccess.value = '已開始下載正式名單 CSV。'
        } catch (e) {
            exportError.value =
                e?.status === 403 || e?.code === 'UNIT_FORBIDDEN'
                    ? '你不是這個活動所屬單位的管理者，無法匯出名單。'
                    : e?.message || '匯出失敗，請稍後再試。'
        } finally {
            exporting.value = false
        }
    }

    onMounted(async () => {
        try {
            const [detail, list] = await Promise.all([
                request(`/events/${route.params.id}`),
                request(`/events/${route.params.id}/registrations`),
            ])
            event.value = detail
            roster.value = list
        } catch (e) {
            error.value = e.status === 403 ? '你不是這個活動所屬單位的管理者，無法查看名單。' : e.message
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
