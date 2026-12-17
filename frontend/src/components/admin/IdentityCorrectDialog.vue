<template>
    <!-- 系統管理員更正使用者身分別對話框 (ER-US-I07) -->
    <div v-if="open && user" class="dialog-backdrop" role="presentation">
        <div ref="dialogEl" class="dialog panel" role="dialog" aria-modal="true" tabindex="-1" aria-labelledby="identity-dialog-title">
            <h2 id="identity-dialog-title">{{ $tr('更正使用者身分別') }}</h2>
            <p class="dialog-user muted">
                {{ $tr('對象：') }}<strong>{{ user.name }}</strong>（{{ user.email }}）
            </p>

            <p v-if="validationError" class="alert alert-error" role="alert">{{ validationError }}</p>
            <p v-if="errorMessage" class="alert alert-error" role="alert">{{ errorMessage }}</p>

            <!-- 步驟一：填寫新身分別、所屬單位與年級 -->
            <form v-if="step === 'edit'" @submit.prevent="proceedToConfirm">
                <div class="field">
                    <label for="correct-identity" class="required">{{ $t('m_41ffd283547a') }}</label>
                    <select id="correct-identity" ref="identitySelect" v-model="form.identity" :disabled="submitting">
                        <option value="student">{{ $t('m_5dae0412916e') }}</option>
                        <option value="teacher">{{ $t('m_00034f2a3b00') }}</option>
                        <option value="staff">{{ $t('m_70631896b9bd') }}</option>
                    </select>
                </div>

                <div class="field">
                    <label for="correct-department" class="required">
                        {{ form.identity === 'staff' ? $tr('所屬行政單位') : $tr('所屬系所') }}
                    </label>
                    <select id="correct-department" v-model="form.department_id" :disabled="submitting">
                        <option value="">
                            {{ form.identity === 'staff' ? $tr('請選擇啟用中的行政單位…') : $tr('請選擇啟用中的系所…') }}
                        </option>
                        <option v-for="unit in availableUnits" :key="unit.id" :value="String(unit.id)">
                            {{ $tr(unit.name) }}
                        </option>
                    </select>
                    <span class="hint">
                        {{ form.identity === 'staff' ? $tr('行政人員須搭配啟用中的行政單位。') : $tr('學生與教師須搭配啟用中的系所。') }}
                    </span>
                </div>

                <div v-if="form.identity === 'student'" class="field">
                    <label for="correct-grade" class="required">{{ $t('m_e5709b804ec9') }}</label>
                    <select id="correct-grade" v-model="form.grade" :disabled="submitting">
                        <option value="">{{ $tr('請選擇年級…') }}</option>
                        <option v-for="item in GRADES" :key="item.value" :value="String(item.value)">
                            {{ $tr(item.label) }}
                        </option>
                    </select>
                </div>

                <div class="dialog-actions">
                    <button class="btn btn-outline" type="button" :disabled="submitting" @click="$emit('cancel')">
                        {{ $t('m_4d0b4688c787') }}
                    </button>
                    <button class="btn" type="submit" data-testid="identity-next-step" :disabled="submitting">
                        {{ $tr('下一步：確認變更') }}
                    </button>
                </div>
            </form>

            <!-- 步驟二：修改前後二次確認 -->
            <div v-else class="confirm-box">
                <p class="confirm-lead">
                    {{ $tr('即將變更「') }}<strong>{{ user.name }}</strong>{{ $tr('」的身分別資料，此操作將寫入系統稽核紀錄，請再次核對：') }}
                </p>
                <dl class="diff-list">
                    <div class="diff-row">
                        <dt>{{ $tr('修改前') }}</dt>
                        <dd>{{ beforeSummary }}</dd>
                    </div>
                    <div class="diff-row">
                        <dt>{{ $tr('修改後') }}</dt>
                        <dd class="after-val">{{ afterSummary }}</dd>
                    </div>
                </dl>
                <div class="dialog-actions">
                    <button class="btn btn-outline" type="button" :disabled="submitting" @click="step = 'edit'">
                        {{ $tr('返回修改') }}
                    </button>
                    <button
                        ref="confirmButton"
                        class="btn"
                        type="button"
                        data-testid="identity-confirm-submit"
                        :disabled="submitting"
                        @click="submitConfirm"
                    >
                        {{ submitting ? $tr('更正中…') : $tr('確認更正') }}
                    </button>
                </div>
            </div>
        </div>
    </div>
</template>

<script setup>
    import { computed, nextTick, onBeforeUnmount, reactive, ref, watch } from 'vue'
    import { GRADES, IDENTITY_LABELS, gradeLabel } from '../../format'
    import { tr } from '../../i18n'

    const props = defineProps({
        open: { type: Boolean, default: false },
        user: { type: Object, default: null },
        units: { type: Array, default: () => [] },
        submitting: { type: Boolean, default: false },
        errorMessage: { type: String, default: '' },
    })

    const emit = defineEmits(['cancel', 'confirm'])

    const dialogEl = ref(null)
    const identitySelect = ref(null)
    const confirmButton = ref(null)
    const step = ref('edit')
    const validationError = ref('')
    const form = reactive({
        identity: 'student',
        department_id: '',
        grade: '',
    })
    let previouslyFocused = null

    const FOCUSABLE_SELECTOR =
        'button:not(:disabled), select:not(:disabled), input:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'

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
        const idLabel = tr(IDENTITY_LABELS[props.user.identity]) || props.user.identity || '—'
        const deptName = props.user.department ? tr(props.user.department.name) : tr('未設定單位')
        if (props.user.identity === 'student') {
            const gradeNote = props.user.grade != null ? gradeLabel(props.user.grade) : tr('原年級未知（後端列表未提供）')
            return `${idLabel}（${deptName}，${gradeNote}）`
        }
        return `${idLabel}（${deptName}）`
    })

    const afterSummary = computed(() => {
        const idLabel = tr(IDENTITY_LABELS[form.identity]) || form.identity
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

    function restoreFocus() {
        if (previouslyFocused && typeof previouslyFocused.focus === 'function') {
            previouslyFocused.focus()
        }
        previouslyFocused = null
    }

    function onKeydown(event) {
        if (!props.open) return
        if (event.key === 'Escape') {
            if (!props.submitting) {
                emit('cancel')
            }
            return
        }
        if (event.key === 'Tab' && dialogEl.value) {
            const focusables = Array.from(dialogEl.value.querySelectorAll(FOCUSABLE_SELECTOR))
            if (focusables.length === 0) {
                event.preventDefault()
                dialogEl.value.focus()
                return
            }
            const first = focusables[0]
            const last = focusables[focusables.length - 1]
            if (event.shiftKey) {
                if (document.activeElement === first || !dialogEl.value.contains(document.activeElement)) {
                    event.preventDefault()
                    last.focus()
                }
            } else if (document.activeElement === last || !dialogEl.value.contains(document.activeElement)) {
                event.preventDefault()
                first.focus()
            }
        }
    }

    watch(
        () => [props.open, props.user],
        async ([isOpen], oldVal) => {
            const wasOpen = Boolean(oldVal?.[0])
            if (isOpen && props.user) {
                if (!wasOpen) {
                    previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null
                }
                initializeForm()
                window.addEventListener('keydown', onKeydown)
                await nextTick()
                identitySelect.value?.focus()
            } else {
                window.removeEventListener('keydown', onKeydown)
                if (wasOpen) {
                    await nextTick()
                    restoreFocus()
                }
            }
        },
        { immediate: true },
    )

    watch(step, async (nextStep) => {
        if (!props.open) return
        await nextTick()
        if (nextStep === 'confirm') {
            confirmButton.value?.focus()
        } else {
            identitySelect.value?.focus()
        }
    })

    watch(
        () => props.submitting,
        async (isSubmitting, wasSubmitting) => {
            if (wasSubmitting && !isSubmitting && props.open) {
                await nextTick()
                if (step.value === 'confirm') {
                    confirmButton.value?.focus()
                } else {
                    identitySelect.value?.focus()
                }
            }
        },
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
            validationError.value = tr('請選擇有效的身分別。')
            return
        }
        const deptValid =
            Boolean(form.department_id) &&
            availableUnits.value.some((unit) => String(unit.id) === String(form.department_id))
        if (!deptValid) {
            validationError.value =
                form.identity === 'staff' ? tr('請選擇啟用中的行政單位。') : tr('請選擇啟用中的系所。')
            return
        }
        if (form.identity === 'student' && !form.grade) {
            validationError.value = tr('身分別為學生時，必須選擇年級。')
            return
        }
        const sameIdentity = form.identity === props.user?.identity
        const sameDept = Number(form.department_id) === Number(props.user?.department?.id)
        const sameGrade =
            form.identity !== 'student' ||
            (props.user?.grade != null && Number(form.grade) === Number(props.user.grade))
        if (sameIdentity && sameDept && sameGrade) {
            validationError.value = tr('身分別與所屬單位未變更，無需送出更正。')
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
