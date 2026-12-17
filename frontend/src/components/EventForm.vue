<template>
    <!-- Fields shared by the create and edit event pages; the parent owns form, errors and submit. -->
    <fieldset>
        <legend>{{ $t('m_415990898886') }}</legend>
        <div :class="['field', { invalid: errors.unit_id }]">
            <label for="unit" class="required">{{ $t('m_7c32aa450283') }}</label>
            <select id="unit" v-model="form.unit_id" :disabled="unitLocked">
                <option disabled value="">{{ $t('m_9d72e0df80ca') }}</option>
                <option v-for="unit in units" :key="unit.id" :value="unit.id">{{ $tr(unit.name) }}</option>
            </select>
            <span v-if="unitLocked && editing" class="hint">{{ $tr('活動建立後不能更改主辦單位。') }}</span>
            <span v-if="errors.unit_id" class="error">{{ $tr(errors.unit_id) }}</span>
        </div>
        <div :class="['field', { invalid: errors.name }]">
            <label for="name" class="required">{{ $t('m_91473540276f') }}</label>
            <input id="name" v-model="form.name" maxlength="200" />
            <span v-if="errors.name" class="error">{{ $tr(errors.name) }}</span>
        </div>
        <div :class="['field', { invalid: errors.type }]">
            <label for="type" class="required">{{ $t('m_c95fdf183d1c') }}</label>
            <select id="type" v-model="form.type">
                <option disabled value="">{{ $t('m_9d72e0df80ca') }}</option>
                <option v-for="item in typeOptions" :key="item.name" :value="item.name">{{ $tr(item.name) }}</option>
            </select>
            <span v-if="errors.type" class="error">{{ $tr(errors.type) }}</span>
        </div>
        <div :class="['field', { invalid: errors.description }]">
            <label for="description" class="required">{{ $t('m_de66c2052525') }}</label>
            <textarea id="description" v-model="form.description"></textarea>
            <span v-if="errors.description" class="error">{{ $tr(errors.description) }}</span>
        </div>
    </fieldset>

    <fieldset>
        <legend>{{ $t('m_909e7d84d232') }}</legend>
        <div class="two-col">
            <div :class="['field', { invalid: errors.start_time }]">
                <label for="start" class="required">{{ $t('m_c7b020b4c2ba') }}</label>
                <DateTimeInput id="start" v-model="form.start_time" :label="$t('m_c7b020b4c2ba')" />
                <span v-if="errors.start_time" class="error">{{ $tr(errors.start_time) }}</span>
            </div>
            <div :class="['field', { invalid: errors.end_time }]">
                <label for="end" class="required">{{ $t('m_2e47538e7454') }}</label>
                <DateTimeInput id="end" v-model="form.end_time" :label="$t('m_2e47538e7454')" />
                <span v-if="errors.end_time" class="error">{{ $tr(errors.end_time) }}</span>
            </div>
        </div>
        <div :class="['field', { invalid: errors.location }]">
            <label for="location" class="required">{{ $t('m_4260682efe89') }}</label>
            <input id="location" v-model="form.location" maxlength="255" />
            <MapPicker :form="form" />
            <span v-if="errors.latitude" class="error">{{ $tr(errors.latitude) }}</span>
            <span v-if="errors.location" class="error">{{ $tr(errors.location) }}</span>
        </div>
        <div class="two-col">
            <div :class="['field', { invalid: errors.registration_start }]">
                <label for="reg-start" class="required">{{ $t('m_d662698187cb') }}</label>
                <DateTimeInput id="reg-start" v-model="form.registration_start" :label="$t('m_d662698187cb')" />
                <span v-if="errors.registration_start" class="error">{{ $tr(errors.registration_start) }}</span>
            </div>
            <div :class="['field', { invalid: errors.registration_deadline }]">
                <label for="reg-end" class="required">{{ $t('m_c51792c90611') }}</label>
                <DateTimeInput id="reg-end" v-model="form.registration_deadline" :label="$t('m_c51792c90611')" />
                <span class="hint">{{ $tr('截止時間當下起即不可報名，且不可晚於活動開始。') }}</span>
                <span v-if="errors.registration_deadline" class="error">{{ $tr(errors.registration_deadline) }}</span>
            </div>
        </div>
    </fieldset>

    <fieldset>
        <legend>{{ $t('m_503d8160ac98') }}</legend>
        <div :class="['field', { invalid: errors.capacity }]">
            <label for="capacity">{{ $t('m_2b4165d3f937') }}</label>
            <input id="capacity" v-model="form.capacity" type="number" min="1" step="1" inputmode="numeric" />
            <span class="hint">{{ editing ? $tr('留空表示不限名額；不可低於目前已報名人數。') : $tr('留空表示不限名額。') }}</span>
            <span v-if="errors.capacity" class="error">{{ $tr(errors.capacity) }}</span>
        </div>
        <!-- 候補設定 (ER-US-C07)：不限名額時無法開啟；開啟後預設為名額上限的一半（無條件進位） -->
        <div :class="['field', { invalid: errors.waitlist_enabled }]">
            <label class="checkbox-row" for="waitlist-enabled">
                <input id="waitlist-enabled" v-model="form.waitlist_enabled" type="checkbox" :disabled="!hasValidCapacity" />
                <span>{{ $t('m_b1f7d2a386cc') }}</span>
            </label>
            <span class="hint">
                {{ hasValidCapacity ? $tr('額滿後開放候補，有人取消時依先到先補自動遞補，不需本人確認。') : $tr('不限名額的活動不會額滿，無法開啟候補。') }}
            </span>
            <span v-if="errors.waitlist_enabled" class="error">{{ $tr(errors.waitlist_enabled) }}</span>
        </div>
        <div v-if="form.waitlist_enabled" :class="['field', { invalid: errors.waitlist_capacity }]">
            <label for="waitlist-capacity" class="required">{{ $t('m_9aa1afb93117') }}</label>
            <input id="waitlist-capacity" v-model="form.waitlist_capacity" type="number" min="1" step="1" inputmode="numeric"
                @input="onWaitlistCapacityInput" />
            <span class="hint">
                {{ editing ? $tr('預設為名額上限的一半（無條件進位）；不可低於目前候補人數。') : $tr('預設為名額上限的一半（無條件進位），可調整為其他正整數。') }}
            </span>
            <span v-if="errors.waitlist_capacity" class="error">{{ $tr(errors.waitlist_capacity) }}</span>
        </div>
        <div :class="['field', { invalid: errors.contact_information }]">
            <label for="contact" class="required">{{ $t('m_d7d0ef3dfdea') }}</label>
            <input id="contact" v-model="form.contact_information" maxlength="255" :placeholder="$tr('例如：活動窗口 Email 或分機')" />
            <span v-if="errors.contact_information" class="error">{{ $tr(errors.contact_information) }}</span>
        </div>
        <div class="field">
            <label for="notes">{{ $t('m_c786dc0438e8') }}</label>
            <textarea id="notes" v-model="form.notes"></textarea>
        </div>
    </fieldset>

    <!-- 報名資格限制 (ER-US-C08)：三種條件皆可複選，未設定時所有一般使用者皆可報名 -->
    <fieldset>
        <legend>{{ $t('m_33f43c1365de') }}</legend>
        <p class="hint eligibility-hint">{{ $tr('選填。未勾選任何條件表示不限；三種條件可複選，每種條件可選多個值。') }}</p>

        <div :class="['field', { invalid: errors.eligibility_identities }]">
            <span class="group-label">{{ $t('m_41ffd283547a') }}</span>
            <div class="checkbox-grid">
                <label v-for="(label, key) in IDENTITY_LABELS" :key="key" class="checkbox-option">
                    <input v-model="form.eligibility_identities" type="checkbox" :value="key" />
                    <span>{{ $tr(label) }}</span>
                </label>
            </div>
            <span v-if="errors.eligibility_identities" class="error">{{ $tr(errors.eligibility_identities) }}</span>
        </div>

        <div :class="['field', { invalid: errors.eligibility_department_ids }]">
            <span class="group-label">{{ $t('m_172545842ec9') }}</span>
            <div v-if="departments.length" class="unit-group">
                <span class="subgroup-label">{{ $t('m_794ba1cdb383') }}</span>
                <div class="checkbox-grid">
                    <label v-for="unit in departments" :key="unit.id" class="checkbox-option">
                        <input v-model="form.eligibility_department_ids" type="checkbox" :value="unit.id" />
                        <span>{{ $tr(unit.name) }}</span>
                    </label>
                </div>
            </div>
            <div v-if="offices.length" class="unit-group">
                <span class="subgroup-label">{{ $t('m_42faa098cd8f') }}</span>
                <div class="checkbox-grid">
                    <label v-for="unit in offices" :key="unit.id" class="checkbox-option">
                        <input v-model="form.eligibility_department_ids" type="checkbox" :value="unit.id" />
                        <span>{{ $tr(unit.name) }}</span>
                    </label>
                </div>
            </div>
            <div v-if="inactiveDepartmentIds.length" class="unit-group">
                <span class="subgroup-label">{{ $tr('已停用單位（請取消勾選後再儲存）') }}</span>
                <div class="checkbox-grid">
                    <label v-for="unitId in inactiveDepartmentIds" :key="unitId" class="checkbox-option">
                        <input v-model="form.eligibility_department_ids" type="checkbox" :value="unitId" />
                        <span>{{ $tr('已停用單位（ID: {0}）', [unitId]) }}</span>
                    </label>
                </div>
            </div>
            <span v-if="!departments.length && !offices.length && !inactiveDepartmentIds.length" class="hint">{{ $tr('尚無可選的系所或行政單位。') }}</span>
            <span v-if="errors.eligibility_department_ids" class="error">{{ $tr(errors.eligibility_department_ids) }}</span>
        </div>

        <div :class="['field', { invalid: errors.eligibility_grades }]">
            <span class="group-label">{{ $t('m_e5709b804ec9') }}</span>
            <div class="checkbox-grid">
                <label v-for="grade in GRADES" :key="grade.value" class="checkbox-option">
                    <input v-model="form.eligibility_grades" type="checkbox" :value="grade.value" />
                    <span>{{ $tr(grade.label) }}</span>
                </label>
            </div>
            <span v-if="errors.eligibility_grades" class="error">{{ $tr(errors.eligibility_grades) }}</span>
        </div>
    </fieldset>
</template>

<script setup>
    import DateTimeInput from "./DateTimeInput.vue"
    import MapPicker from "./MapPicker.vue"
    import { computed, ref, watch } from 'vue'
    import { defaultWaitlistCapacity, isPositiveInt } from '../eventForm'
    import { GRADES, IDENTITY_LABELS } from '../format'

    const props = defineProps({
        form: { type: Object, required: true },
        errors: { type: Object, required: true },
        units: { type: Array, required: true },
        types: { type: Array, required: true },
        departments: { type: Array, default: () => [] },
        offices: { type: Array, default: () => [] },
        unitLocked: { type: Boolean, default: false },
        editing: { type: Boolean, default: false },
    })

    const hasValidCapacity = computed(() => isPositiveInt(props.form.capacity))
    const activeUnitIds = computed(() => new Set([
        ...props.departments.map((unit) => Number(unit.id)),
        ...props.offices.map((unit) => Number(unit.id)),
    ]))
    const inactiveDepartmentIds = computed(() => {
        const selected = Array.isArray(props.form.eligibility_department_ids) ? props.form.eligibility_department_ids : []
        return selected.map(Number).filter((id) => Number.isInteger(id) && id > 0 && !activeUnitIds.value.has(id))
    })

    // L1: in edit mode, treat an existing saved waitlist_capacity as customized so capacity edits don't overwrite it.
    const waitlistCapacityCustomized = ref(
        Boolean(props.editing && props.form.waitlist_enabled && String(props.form.waitlist_capacity).trim() !== '')
    )
    // M1: stash previous waitlist_capacity when unchecked so re-checking restores it.
    const savedWaitlistCapacity = ref('')

    function onWaitlistCapacityInput() {
        waitlistCapacityCustomized.value = String(props.form.waitlist_capacity).trim() !== ''
    }

    watch(() => props.form.capacity, (newCapacity, oldCapacity) => {
        if (!isPositiveInt(newCapacity)) {
            const current = String(props.form.waitlist_capacity).trim()
            if (current !== '') savedWaitlistCapacity.value = current
            props.form.waitlist_enabled = false
            props.form.waitlist_capacity = ''
            waitlistCapacityCustomized.value = false
            props.errors.waitlist_enabled = ''
            props.errors.waitlist_capacity = ''
            return
        }
        if (props.form.waitlist_enabled && !waitlistCapacityCustomized.value) {
            const current = String(props.form.waitlist_capacity).trim()
            if (current === '' || current === defaultWaitlistCapacity(oldCapacity)) {
                props.form.waitlist_capacity = defaultWaitlistCapacity(newCapacity)
            }
        }
    })

    watch(() => props.form.waitlist_enabled, (enabled) => {
        if (!enabled) {
            const current = String(props.form.waitlist_capacity).trim()
            if (current !== '') savedWaitlistCapacity.value = current
            props.form.waitlist_capacity = ''
            waitlistCapacityCustomized.value = false
            props.errors.waitlist_enabled = ''
            props.errors.waitlist_capacity = ''
            return
        }
        if (!hasValidCapacity.value) {
            props.form.waitlist_enabled = false
            props.form.waitlist_capacity = ''
            return
        }
        if (String(props.form.waitlist_capacity).trim() === '') {
            if (savedWaitlistCapacity.value !== '') {
                props.form.waitlist_capacity = savedWaitlistCapacity.value
                waitlistCapacityCustomized.value = true
            } else {
                props.form.waitlist_capacity = defaultWaitlistCapacity(props.form.capacity)
                waitlistCapacityCustomized.value = false
            }
        }
    })

    // A disabled type stays selectable on events that already use it.
    const typeOptions = computed(() => {
        const options = props.types.slice()
        if (props.form.type && !options.some((item) => item.name === props.form.type)) {
            options.push({ name: props.form.type })
        }
        return options
    })
</script>

<style scoped>
    fieldset {
        border: none;
        border-top: 1px solid var(--border);
        margin: 20px 0 0;
        padding: 16px 0 0;
        min-width: 0;
    }
    legend {
        font-weight: 700;
        color: var(--brand);
        padding: 0 8px 0 0;
    }
    .two-col {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
        gap: 0 16px;
    }
    .checkbox-row {
        display: inline-flex;
        align-items: center;
        gap: 8px;
        font-weight: 600;
        cursor: pointer;
    }
    .checkbox-row input {
        width: auto;
        margin: 0;
    }
    .eligibility-hint {
        margin: 0 0 12px;
    }
    .group-label {
        display: block;
        font-weight: 600;
        margin-bottom: 6px;
    }
    .unit-group {
        margin-bottom: 10px;
    }
    .subgroup-label {
        display: block;
        font-size: 0.9rem;
        color: var(--muted);
        margin-bottom: 4px;
    }
    .checkbox-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
        gap: 6px 12px;
    }
    .checkbox-option {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        font-weight: 400;
        cursor: pointer;
    }
    .checkbox-option input {
        width: auto;
        margin: 0;
    }
</style>
