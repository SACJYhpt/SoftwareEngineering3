<template>
    <!-- 系統管理員更正使用者身分別對話框 (ER-US-I07) -->
    <div v-if="open && user" class="dialog-backdrop" role="presentation">
        <div class="dialog panel" role="dialog" aria-modal="true" aria-labelledby="identity-dialog-title">
            <h2 id="identity-dialog-title">更正使用者身分別</h2>
            <p class="dialog-user muted">
                對象：<strong>{{ user.name }}</strong>（{{ user.email }}）
            </p>

            <p v-if="validationError" class="alert alert-error" role="alert">{{ validationError }}</p>
            <p v-if="errorMessage" class="alert alert-error" role="alert">{{ errorMessage }}</p>

            <!-- 步驟一：填寫新身分別、所屬單位與年級 -->
            <form v-if="step === 'edit'" @submit.prevent="proceedToConfirm">
                <div class="field">
                    <label for="correct-identity" class="required">身分別</label>
                    <select id="correct-identity" ref="identitySelect" v-model="form.identity" :disabled="submitting">
                        <option value="student">學生</option>
                        <option value="teacher">教師</option>
                        <option value="staff">行政人員</option>
                    </select>
                </div>

                <div class="field">
                    <label for="correct-department" class="required">
                        {{ form.identity === 'staff' ? '所屬行政單位' : '所屬系所' }}
                    </label>
                    <select id="correct-department" v-model="form.department_id" :disabled="submitting">
                        <option value="">
                            {{ form.identity === 'staff' ? '請選擇啟用中的行政單位…' : '請選擇啟用中的系所…' }}
                        </option>
                        <option v-for="unit in availableUnits" :key="unit.id" :value="String(unit.id)">
                            {{ unit.name }}
                        </option>
                    </select>
                    <span class="hint">
                        {{ form.identity === 'staff' ? '行政人員須搭配啟用中的行政單位。' : '學生與教師須搭配啟用中的系所。' }}
                    </span>
                </div>

                <div v-if="form.identity === 'student'" class="field">
                    <label for="correct-grade" class="required">年級</label>
                    <select id="correct-grade" v-model="form.grade" :disabled="submitting">
                        <option value="">請選擇年級…</option>
                        <option v-for="item in GRADES" :key="item.value" :value="String(item.value)">
                            {{ item.label }}
                        </option>
                    </select>
                </div>

                <div class="dialog-actions">
                    <button class="btn btn-outline" type="button" :disabled="submitting" @click="$emit('cancel')">
                        取消
                    </button>
                    <button class="btn" type="submit" data-testid="identity-next-step" :disabled="submitting">
                        下一步：確認變更
                    </button>
                </div>
            </form>

            <!-- 步驟二：修改前後二次確認 -->
            <div v-else class="confirm-box">
                <p class="confirm-lead">
                    即將變更「<strong>{{ user.name }}</strong>」的身分別資料，此操作將寫入系統稽核紀錄，請再次核對：
                </p>
                <dl class="diff-list">
                    <div class="diff-row">
                        <dt>修改前</dt>
                        <dd>{{ beforeSummary }}</dd>
                    </div>
                    <div class="diff-row">
                        <dt>修改後</dt>
                        <dd class="after-val">{{ afterSummary }}</dd>
                    </div>
                </dl>
                <div class="dialog-actions">
                    <button class="btn btn-outline" type="button" :disabled="submitting" @click="step = 'edit'">
                        返回修改
                    </button>
                    <button
                        class="btn"
                        type="button"
                        data-testid="identity-confirm-submit"
                        :disabled="submitting"
                        @click="submitConfirm"
                    >
                        {{ submitting ? '更正中…' : '確認更正' }}
                    </button>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup>
    import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
    import { GRADES, IDENTITY_LABELS, gradeLabel } from '../../format'

    const props = defineProps({
        open: { type: Boolean, default: false },
        user: { type: Object, default: null },
        units: { type: Array, default: () => [] },
        submitting: { type: Boolean, default: false },
        errorMessage: { type: String, default: '' },
    })

    const emit = defineEmits(['cancel', 'confirm'])

    const identitySelect = ref(null)
    const step = ref('edit')
    const validationError = ref('')
    const form = reactive({
        identity: 'student',
        department_id: '',
        grade: '',
    })

    const requiredKind = computed(() => (form.identity === 'staff' ? 'office' : 'department'))

    const availableUnits = computed(() =>
        props.units.filter((unit) => unit.is_active && unit.kind === requiredKind.value),
    )

    const selectedUnitName = computed(() => {
        const match = availableUnits.value.find((unit) => String(unit.id) === String(form.department_id))
        return match ? match.name : '—'
    })

    const beforeSummary = computed(() => {
        if (!props.user) return '—'
        const idLabel = IDENTITY_LABELS[props.user.identity] || props.user.identity || '—'
        const deptName = props.user.department ? props.user.department.name : '未設定單位'
        return `${idLabel}（${deptName}）`
    })

    const afterSummary = computed(() => {
        const idLabel = IDENTITY_LABELS[form.identity] || form.identity
        if (form.identity === 'student') {
            return `${idLabel}（${selectedUnitName.value}，${gradeLabel(form.grade)}）`
        }
        return `${idLabel}（${selectedUnitName.value}）`
    })

    function initializeForm() {
        step.value = 'edit'
        validationError.value = ''
        const currentIdentity = props.user?.identity || 'student'
        form.identity = currentIdentity
        const targetKind = currentIdentity === 'staff' ? 'office' : 'department'
        const currentDeptId = props.user?.department?.id
        const validCurrentDept = props.units.some(
            (unit) => unit.is_active && unit.kind === targetKind && unit.id === currentDeptId,
        )
        form.department_id = validCurrentDept ? String(currentDeptId) : ''
        // GET /admin/users does not include grade; require explicit selection when target is student.
        form.grade = currentIdentity === 'student' && props.user?.grade != null ? String(props.user.grade) : ''
    }

    function onKeydown(event) {
        if (event.key === 'Escape' && props.open && !props.submitting) {
            emit('cancel')
        }
    }

    watch(
        () => [props.open, props.user],
        async ([isOpen]) => {
            if (isOpen && props.user) {
                initializeForm()
                window.addEventListener('keydown', onKeydown)
                await nextTick()
                identitySelect.value?.focus()
            } else {
                window.removeEventListener('keydown', onKeydown)
            }
        },
        { immediate: true },
    )

    // Keep department_id and grade consistent whenever identity changes.
    watch(
        () => form.identity,
        (nextIdentity) => {
            const stillValid = availableUnits.value.some((unit) => String(unit.id) === String(form.department_id))
            if (!stillValid) {
                form.department_id = ''
            }
            if (nextIdentity !== 'student') {
                form.grade = ''
            }
            validationError.value = ''
        },
    )

    onBeforeUnmount(() => {
        window.removeEventListener('keydown', onKeydown)
    })

    function proceedToConfirm() {
        validationError.value = ''
        if (!['student', 'teacher', 'staff'].includes(form.identity)) {
            validationError.value = '請選擇有效的身分別。'
            return
        }
        const deptValid =
            Boolean(form.department_id) &&
            availableUnits.value.some((unit) => String(unit.id) === String(form.department_id))
        if (!deptValid) {
            validationError.value =
                form.identity === 'staff' ? '請選擇啟用中的行政單位。' : '請選擇啟用中的系所。'
            return
        }
        if (form.identity === 'student' && !form.grade) {
            validationError.value = '身分別為學生時，必須選擇年級。'
            return
        }
        step.value = 'confirm'
    }

    function submitConfirm() {
        if (props.submitting) return
        emit('confirm', {
            identity: form.identity,
            department_id: Number(form.department_id),
            grade: form.identity === 'student' ? Number(form.grade) : null,
        })
    }
</script>

<style scoped>
    .dialog-backdrop {
        position: fixed;
        inset: 0;
        background: rgba(15, 23, 42, 0.5);
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        z-index: 200;
    }
    .dialog {
        width: min(100%, 500px);
        max-height: 85vh;
        overflow-y: auto;
        margin: 0;
    }
    .dialog h2 {
        margin: 0 0 6px;
        font-size: 1.2rem;
    }
    .dialog-user {
        margin: 0 0 16px;
        overflow-wrap: anywhere;
    }
    .confirm-lead {
        margin: 0 0 12px;
    }
    .diff-list {
        margin: 0 0 20px;
        padding: 12px 14px;
        background: var(--bg);
        border: 1px solid var(--border);
        border-radius: 8px;
        display: grid;
        gap: 8px;
    }
    .diff-row {
        display: grid;
        grid-template-columns: 64px 1fr;
        gap: 8px;
        align-items: baseline;
    }
    .diff-row dt {
        font-weight: 700;
        color: var(--muted);
    }
    .diff-row dd {
        margin: 0;
        overflow-wrap: anywhere;
    }
    .after-val {
        font-weight: 700;
        color: var(--brand);
    }
    .dialog-actions {
        display: flex;
        justify-content: flex-end;
        flex-wrap: wrap;
        gap: 10px;
        margin-top: 16px;
    }
</style>
