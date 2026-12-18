<template>
    <main class="page narrow"><LanguageSwitch />
        <div v-if="registeredEmail" class="panel">
            <h1>{{ $t('m_f66867062d2b') }}</h1>
            <p class="alert alert-ok">{{ $t('m_244b48cb943d') }} <strong>{{ registeredEmail }}</strong>{{ $t('m_6b63686a138c') }}</p>
            <ResendVerification :email="registeredEmail" :prompt="$t('m_856eebfba91c')" />
            <router-link to="/login" class="btn btn-large">{{ $t('m_8c61cde6ac33') }}</router-link>
        </div>

        <form v-else class="panel" novalidate @submit.prevent="onSubmit">
            <h1>{{ $t('m_ae6d6115c326') }}</h1>
            <p class="muted">{{ $t('m_90661bb0b1ab') }}<router-link to="/faq">{{ $t('m_1b3b6e16ee58') }}</router-link></p>

            <div :class="['field', { invalid: errors.email }]">
                <label for="email" class="required">{{ $t('m_42b4f441662a') }}</label>
                <input id="email" v-model.trim="form.email" type="email" autocomplete="email" />
                <span v-if="errors.email" class="error">{{ $tr(errors.email) }}</span>
            </div>
            <div :class="['field', { invalid: errors.name }]">
                <label for="name" class="required">{{ $t('m_be4c2616b177') }}</label>
                <input id="name" v-model.trim="form.name" maxlength="100" autocomplete="name" />
                <span v-if="errors.name" class="error">{{ $tr(errors.name) }}</span>
            </div>
            <div :class="['field', { invalid: errors.identity }]">
                <label for="identity" class="required">{{ $t('m_41ffd283547a') }}</label>
                <select id="identity" v-model="form.identity">
                    <option disabled value="">{{ $t('m_9d72e0df80ca') }}</option>
                    <option v-for="(label, key) in IDENTITY_LABELS" :key="key" :value="key">{{ $tr(label) }}</option>
                </select>
                <span class="hint">{{ $t('m_4a3e10f79b2c') }}</span>
                <span v-if="errors.identity" class="error">{{ $tr(errors.identity) }}</span>
            </div>
            <!-- 學生與教師選系所；行政人員選行政單位 -->
            <div :class="['field', { invalid: errors.department_id }]">
                <label for="department" class="required">{{ $tr(unitLabel) }}</label>
                <select id="department" v-model="form.department_id" :disabled="!form.identity">
                    <option disabled value="">{{ form.identity ? $t('m_9d72e0df80ca') : $t('m_dc0564c85845') }}</option>
                    <option v-for="unit in units" :key="unit.id" :value="unit.id">{{ $tr(unit.name) }}</option>
                </select>
                <span v-if="errors.department_id" class="error">{{ $tr(errors.department_id) }}</span>
            </div>
            <div v-if="form.identity === 'student'" :class="['field', { invalid: errors.grade }]">
                <label for="grade" class="required">{{ $t('m_e5709b804ec9') }}</label>
                <select id="grade" v-model="form.grade">
                    <option disabled value="">{{ $t('m_9d72e0df80ca') }}</option>
                    <option v-for="grade in GRADES" :key="grade.value" :value="grade.value">{{ $tr(grade.label) }}</option>
                </select>
                <span class="hint">{{ $t('m_30a919208e7d') }}</span>
                <span v-if="errors.grade" class="error">{{ $tr(errors.grade) }}</span>
            </div>
            <div :class="['field', { invalid: errors.password }]">
                <label for="password" class="required">{{ $t('m_6e25cb2224f0') }}</label>
                <input id="password" v-model="form.password" type="password" autocomplete="new-password" />
                <span class="hint">{{ $t('m_eb902b5263d8') }}</span>
                <span v-if="errors.password" class="error">{{ $tr(errors.password) }}</span>
            </div>
            <div :class="['field', { invalid: errors.confirm }]">
                <label for="confirm" class="required">{{ $t('m_9bd296c9d1c3') }}</label>
                <input id="confirm" v-model="confirm" type="password" autocomplete="new-password" />
                <span v-if="errors.confirm" class="error">{{ $tr(errors.confirm) }}</span>
            </div>

            <!-- 個資蒐集告知與同意，送出時附上告知版本 (ER-US-A02) -->
            <section :class="['notice', { invalid: errors.consent }]">
                <h2>{{ $t('m_ab68457705e8') }}<span v-if="notice">{{ $tr('（第 {0} 版）', [notice.version]) }}</span></h2>
                <p v-if="locale === 'en'">{{ $tr('以中文版為準') }}</p>
                <p v-if="locale === 'en' && notice && notice.locale !== 'en'" class="alert alert-info">{{ $tr('英文版尚未發布，以下為中文版。') }}</p>
                <p v-if="noticeError" class="alert alert-error">{{ $tr(noticeError) }}</p>
                <div v-else-if="notice" class="notice-text">{{ notice.content }}</div>
                <label class="consent">
                    <input v-model="form.consent" type="checkbox" :disabled="!notice" />
                    {{ $t('m_1b467bdfd37a') }}
                </label>
                <span v-if="errors.consent" class="error">{{ $tr(errors.consent) }}</span>
            </section>

            <div v-if="formError" class="alert alert-error" role="alert">{{ $tr(formError) }}</div>
            <button class="btn btn-large" type="submit" :disabled="submitting || !notice">{{ submitting ? $t('m_4a867f4f6dad') : $t('m_0fae77122940') }}</button>
            <p class="muted note">{{ $t('m_345499ea22e7') }}<router-link to="/login">{{ $t('m_8c61cde6ac33') }}</router-link></p>
        </form>
    </main>
</template>

<script setup>
import LanguageSwitch from '../components/LanguageSwitch.vue'

    import { computed, onMounted, reactive, ref, watch } from 'vue'
    import { fetchDocument } from '../documents'
    import { locale, tr } from '../i18n'
    import { request } from '../api'
    import { GRADES, IDENTITY_LABELS } from '../format'
    import ResendVerification from '../components/ResendVerification.vue'

    const FIELDS = ['email', 'name', 'identity', 'department_id', 'grade', 'password', 'confirm', 'consent']

    const form = reactive({ email: '', name: '', identity: '', department_id: '', grade: '', password: '', consent: false })
    const confirm = ref('')
    const errors = reactive(Object.fromEntries(FIELDS.map((field) => [field, ''])))
    const units = ref([])
    const notice = ref(null)
    const noticeError = ref('')
    const formError = ref('')
    const submitting = ref(false)
    const registeredEmail = ref('')

    // Students and teachers belong to a 系所; administrative staff to a 行政單位.
    const unitKind = computed(() => (form.identity === 'staff' ? 'office' : 'department'))
    const unitLabel = computed(() => (unitKind.value === 'office' ? tr('行政單位') : tr('系所')))

    async function loadUnits() {
        try {
            units.value = await request(`/units?kind=${unitKind.value}`, { withAuth: false })
        } catch (e) {
            formError.value = tr('無法載入{0}清單：', [unitLabel.value]) + e.message
        }
    }

    watch(() => form.identity, (identity, previous) => {
        if (identity !== 'student') form.grade = ''
        // Switching between staff and the other identities changes the list, so the choice is cleared.
        if ((identity === 'staff') !== (previous === 'staff')) {
            form.department_id = ''
            loadUnits()
        }
    })

    function validate() {
        for (const field of FIELDS) errors[field] = ''
        if (!form.email) errors.email = tr('請輸入學校信箱')
        if (!form.name) errors.name = tr('請輸入姓名')
        if (!form.identity) errors.identity = tr('請選擇身分別')
        if (!form.department_id) errors.department_id = tr('請選擇{0}', [unitLabel.value])
        if (form.identity === 'student' && !form.grade) errors.grade = tr('學生須選擇年級')
        if (form.password.length < 8 || !/[A-Za-z]/.test(form.password) || !/[0-9]/.test(form.password)) {
            errors.password = tr('密碼至少 8 碼，且須同時包含英文字母與數字')
        }
        if (confirm.value !== form.password) errors.confirm = tr('兩次輸入的密碼不一致')
        if (!form.consent) errors.consent = tr('須同意個資告知事項才能註冊')
        return FIELDS.every((field) => !errors[field])
    }

    const CODE_FIELDS = {
        SCHOOL_EMAIL_REQUIRED: 'email', EMAIL_ALREADY_REGISTERED: 'email',
        DEPARTMENT_INVALID: 'department_id', PRIVACY_CONSENT_REQUIRED: 'consent',
    }

    let noticeSequence=0
    async function loadNotice() {
        const id=++noticeSequence
        try {
            const data = await fetchDocument('/privacy-notice'); if(id!==noticeSequence)return; notice.value=data
            noticeError.value = ''
        } catch (e) {
            if(id===noticeSequence) noticeError.value = tr('無法載入個資告知事項：') + e.message
        }
    }

    async function onSubmit() {
        formError.value = ''
        if (!validate()) {
            formError.value = tr('請修正標示的欄位後再送出')
            return
        }
        submitting.value = true
        try {
            await request('/auth/register', {
                method: 'POST', withAuth: false,
                body: {
                    email: form.email, name: form.name, identity: form.identity,
                    department_id: Number(form.department_id),
                    grade: form.identity === 'student' ? Number(form.grade) : null,
                    // The language the notice was actually read in; also the account's first language.
                    locale: notice.value.locale, password: form.password, consent: form.consent, privacy_version: notice.value.version,
                },
            })
            registeredEmail.value = form.email.toLowerCase()
        } catch (e) {
            Object.assign(errors, e.fieldErrors || {})
            if (CODE_FIELDS[e.code]) errors[CODE_FIELDS[e.code]] = e.message
            if (e.code === 'PRIVACY_NOTICE_OUTDATED') {
                // The notice changed while the form was open: show the new one and ask again.
                form.consent = false
                await loadNotice()
            }
            formError.value = e.message
        } finally {
            submitting.value = false
        }
    }

    watch(locale, () => { form.consent=false; notice.value=null; loadNotice() })
    onMounted(() => {
        loadNotice()
        loadUnits()
    })
</script>

<style scoped>
    .narrow {
        max-width: 560px;
    }
    h1 {
        margin-top: 0;
    }
    .notice {
        margin: 8px 0 16px;
    }
    .notice h2 {
        font-size: 1.05rem;
        margin: 0 0 8px;
    }
    .notice-text {
        max-height: 220px;
        overflow-y: auto;
        white-space: pre-line;
        padding: 12px;
        border: 1px solid var(--border);
        border-radius: 6px;
        background: var(--bg);
        font-size: 0.92rem;
    }
    .notice.invalid .notice-text {
        border-color: var(--danger);
    }
    .consent {
        display: flex;
        align-items: flex-start;
        gap: 8px;
        margin-top: 10px;
        font-weight: 600;
    }
    .consent input {
        margin-top: 5px;
    }
    .notice .error {
        color: var(--danger);
        font-size: 0.9rem;
    }
    .note {
        text-align: center;
        margin: 14px 0 0;
    }
</style>
