<template>
    <main class="page narrow">
        <router-link to="/manage" class="back-link">{{ $t('m_b6f39fd9162f') }}</router-link>
        <p v-if="loading" class="muted">{{ $t('m_c38b87dd6ecf') }}</p>
        <div v-else-if="loadError" class="panel">
            <h1>{{ $tr('無法修改這個活動') }}</h1>
            <p class="muted">{{ loadError }}</p>
        </div>
        <!-- 修改活動；時間、地點或注意事項變更時，系統會通知已報名者 (ER-US-F01、F02) -->
        <form v-else class="panel" novalidate @submit.prevent="onSubmit">
            <h1>{{ $tr('修改活動') }}</h1>
            <p class="alert alert-info">{{ $tr('修改活動時間、地點或注意事項後，系統會寄信通知所有已報名者，信中列出修改前後的內容。只修改其他欄位不會寄信。') }}</p>
            <EventForm :form="form" :errors="errors" :units="units" :types="types"
                :departments="departments" :offices="offices" unit-locked editing />
            <div v-if="formError" class="alert alert-error" role="alert">{{ $tr(formError) }}</div>
            <button class="btn btn-large" type="submit" :disabled="submitting">{{ submitting ? $tr('儲存中…') : $tr('儲存修改') }}</button>
        </form>

        <OverlapWarningDialog :open="showOverlapDialog" :conflicts="overlapConflicts" :submitting="submitting"
            @cancel="onCancelOverlap" @confirm="onConfirmOverlap" />
    </main>
</template>

<script setup>
    import { onMounted, reactive, ref } from 'vue'
    import { useRoute, useRouter } from 'vue-router'
    import { request } from '../api'
    import { EVENT_CODE_FIELDS, EVENT_FIELDS, emptyEventForm, eventFormToPayload, eventToForm, validateEventForm } from '../eventForm'
    import EventForm from '../components/EventForm.vue'
    import OverlapWarningDialog from '../components/OverlapWarningDialog.vue'
    import { tr } from '../i18n'

    const route = useRoute()
    const router = useRouter()
    const form = reactive(emptyEventForm())
    const errors = reactive(Object.fromEntries(EVENT_FIELDS.map((field) => [field, ''])))
    const units = ref([])
    const types = ref([])
    const departments = ref([])
    const offices = ref([])
    const loading = ref(true)
    const loadError = ref('')
    const formError = ref('')
    const submitting = ref(false)
    const showOverlapDialog = ref(false)
    const overlapConflicts = ref([])
    let original = null

    async function submitEdit(confirmOverlap = false) {
        formError.value = ''
        const startChanged = form.start_time !== original.start_time
        if (!confirmOverlap && !validateEventForm(form, errors, { checkPastStart: startChanged })) {
            formError.value = tr('請修正標示的欄位後再送出')
            return
        }
        const changes = eventFormToPayload(form, original)
        if (Object.keys(changes).length === 0) {
            formError.value = tr('沒有任何變更')
            return
        }
        submitting.value = true
        try {
            const body = confirmOverlap ? { ...changes, confirm_overlap: true } : changes
            await request(`/events/${route.params.id}`, { method: 'PATCH', body })
            showOverlapDialog.value = false
            overlapConflicts.value = []
            router.push(`/events/${route.params.id}`)
        } catch (e) {
            if (e.code === 'SCHEDULE_OVERLAP_CONFIRMATION_REQUIRED') {
                overlapConflicts.value = Array.isArray(e.detail?.conflicts) ? e.detail.conflicts : []
                showOverlapDialog.value = true
                return
            }
            showOverlapDialog.value = false
            Object.assign(errors, e.fieldErrors || {})
            if (EVENT_CODE_FIELDS[e.code]) errors[EVENT_CODE_FIELDS[e.code]] = e.message
            formError.value = e.message
        } finally {
            submitting.value = false
        }
    }

    function onSubmit() {
        return submitEdit(false)
    }

    function onCancelOverlap() {
        showOverlapDialog.value = false
        overlapConflicts.value = []
    }

    function onConfirmOverlap() {
        return submitEdit(true)
    }

    onMounted(async () => {
        try {
            const [eventRes, typeRes, deptRes, officeRes] = await Promise.allSettled([
                request(`/events/${route.params.id}`),
                request('/event-types'),
                request('/units?kind=department'),
                request('/units?kind=office'),
            ])
            if (eventRes.status === 'rejected') {
                loadError.value = eventRes.reason.message
                return
            }
            const event = eventRes.value
            if (['已結束', '已取消'].includes(event.status)) {
                loadError.value = tr('活動{0}，不能再修改。', [tr(event.status)])
                return
            }
            original = eventToForm(event)
            Object.assign(form, eventToForm(event))
            units.value = [event.unit]
            const optionErrors = []
            if (typeRes.status === 'fulfilled') types.value = typeRes.value
            else optionErrors.push(tr('活動類型：') + typeRes.reason.message)
            if (deptRes.status === 'fulfilled') departments.value = deptRes.value
            else optionErrors.push(tr('系所清單：') + deptRes.reason.message)
            if (officeRes.status === 'fulfilled') offices.value = officeRes.value
            else optionErrors.push(tr('行政單位清單：') + officeRes.reason.message)
            if (optionErrors.length) formError.value = tr('部分表單選項載入失敗（') + optionErrors.join('；') + '）'
        } finally {
            loading.value = false
        }
    })
</script>

<style scoped>
    .narrow {
        max-width: 760px;
    }
    h1 {
        margin-top: 0;
    }
    .back-link {
        display: inline-block;
        margin-bottom: 16px;
        text-decoration: none;
        font-weight: 600;
    }
</style>
