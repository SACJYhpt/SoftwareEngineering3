<template>
    <!-- 新增、更名、停用；已被使用的項目不能刪除，只能停用 -->
    <section>
        <form class="panel add" @submit.prevent="create">
            <label class="grow">
                {{ $tr('新增{0}', [noun]) }}
                <input v-model.trim="draft.name" maxlength="100" :placeholder="$tr('{0}名稱', [noun])" />
            </label>
            <label v-if="withKind">
                {{ $t('m_469fb16b34e6') }}
                <select v-model="draft.kind">
                    <option v-for="(label, key) in UNIT_KIND_LABELS" :key="key" :value="key">{{ $tr(label) }}</option>
                </select>
            </label>
            <button class="btn" type="submit" :disabled="busy || !draft.name">{{ $t('m_2cd9e6ce817d') }}</button>
        </form>

        <p v-if="message" :class="['alert', message.ok ? 'alert-ok' : 'alert-error']" role="status">{{ $tr(message.text) }}</p>
        <p v-if="loading" class="muted">{{ $t('m_c38b87dd6ecf') }}</p>
        <div v-else class="table-wrap">
            <table class="table">
                <thead>
                    <tr><th>{{ $t('m_e0d245570aff') }}</th><th v-if="withKind">{{ $t('m_469fb16b34e6') }}</th><th>{{ $t('m_45293595eae3') }}</th><th>{{ $t('m_f3ea6d345e2a') }}</th></tr>
                </thead>
                <tbody>
                    <tr v-for="item in items" :key="item.id">
                        <template v-if="editing && editing.id === item.id">
                            <td><input v-model.trim="editing.name" maxlength="100" :aria-label="$tr('{0}名稱', [noun])" /></td>
                            <td v-if="withKind">
                                <select v-model="editing.kind" :aria-label="$t('m_469fb16b34e6')">
                                    <option v-for="(label, key) in UNIT_KIND_LABELS" :key="key" :value="key">{{ $tr(label) }}</option>
                                </select>
                            </td>
                            <td>
                                <label class="check"><input v-model="editing.is_active" type="checkbox" /> {{ $t('m_ce6c3dc32674') }}</label>
                            </td>
                            <td>
                                <div class="ops">
                                    <button class="btn btn-small" type="button" :disabled="busy || !editing.name" @click="save">{{ $t('m_c7b0321049d5') }}</button>
                                    <button class="btn btn-outline btn-small" type="button" @click="editing = null">{{ $t('m_4d0b4688c787') }}</button>
                                </div>
                            </td>
                        </template>
                        <template v-else>
                            <td>{{ item.name }}</td>
                            <td v-if="withKind">{{ $tr(UNIT_KIND_LABELS[item.kind]) }}</td>
                            <td><span :class="['badge', item.is_active ? 'badge-ok' : 'badge-muted']">{{ item.is_active ? $t('m_ce6c3dc32674') : $t('m_d989e55188c9') }}</span></td>
                            <td>
                                <div class="ops">
                                    <button class="btn btn-outline btn-small" type="button" @click="editing = { ...item }">{{ $t('m_bad46aea44dc') }}</button>
                                    <button class="btn btn-outline btn-small" type="button" :disabled="busy" @click="toggle(item)">{{ item.is_active ? $t('actionDisable') : $t('actionEnable') }}</button>
                                    <button class="btn btn-outline btn-small" type="button" :disabled="busy" @click="remove(item)">{{ $t('m_a48f5d05a68f') }}</button>
                                </div>
                            </td>
                        </template>
                    </tr>
                </tbody>
            </table>
        </div>
        <p class="muted small">{{ hint }}</p>
    </section>
</template>

<script setup>
    import { onMounted, reactive, ref } from 'vue'
    import { request } from '../../api'
    import { UNIT_KIND_LABELS } from '../../format'
    import { tr } from '../../i18n'

    const props = defineProps({
        endpoint: { type: String, required: true }, // /admin/units or /admin/event-types
        noun: { type: String, required: true },
        withKind: { type: Boolean, default: false },
        hint: { type: String, default: '' },
    })

    const items = ref([])
    const loading = ref(true)
    const busy = ref(false)
    const message = ref(null)
    const editing = ref(null)
    const draft = reactive({ name: '', kind: 'department' })

    function body(item) {
        const data = { name: item.name, is_active: item.is_active }
        if (props.withKind) data.kind = item.kind
        return data
    }

    async function load() {
        try {
            items.value = await request(props.endpoint)
        } catch (e) {
            message.value = { ok: false, text: e.message }
        } finally {
            loading.value = false
        }
    }

    async function run(action, success) {
        busy.value = true
        message.value = null
        try {
            await action()
            message.value = { ok: true, text: success }
            await load()
            return true
        } catch (e) {
            message.value = { ok: false, text: e.message }
            return false
        } finally {
            busy.value = false
        }
    }

    async function create() {
        const item = { name: draft.name, kind: draft.kind, is_active: true }
        if (await run(() => request(props.endpoint, { method: 'POST', body: body(item) }), tr('已新增「{0}」', [draft.name]))) {
            draft.name = ''
        }
    }

    async function save() {
        const item = editing.value
        if (await run(() => request(`${props.endpoint}/${item.id}`, { method: 'PUT', body: body(item) }), tr('已更新「{0}」', [item.name]))) {
            editing.value = null
        }
    }

    function toggle(item) {
        const next = { ...item, is_active: !item.is_active }
        run(() => request(`${props.endpoint}/${item.id}`, { method: 'PUT', body: body(next) }),
            tr('已{0}「{1}」', [next.is_active ? tr('啟用') : tr('停用'), item.name]))
    }

    function remove(item) {
        if (!window.confirm(tr('確定要刪除「{0}」嗎？已被使用的{1}無法刪除，只能停用。', [item.name, props.noun]))) return
        run(() => request(`${props.endpoint}/${item.id}`, { method: 'DELETE' }), tr('已刪除「{0}」', [item.name]))
    }

    onMounted(load)
</script>

<style scoped>
    .add {
        display: flex;
        flex-wrap: wrap;
        align-items: end;
        gap: 12px;
        padding: 16px;
        margin-bottom: 16px;
    }
    .add label {
        display: grid;
        gap: 4px;
        font-weight: 600;
        font-size: 0.9rem;
    }
    .add .grow {
        flex: 1 1 220px;
    }
    input,
    select {
        padding: 7px 10px;
        border: 1px solid var(--border);
        border-radius: 6px;
        background: #fff;
        min-width: 0;
    }
    .check {
        display: inline-flex;
        gap: 6px;
        align-items: center;
    }
    .ops {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
    }
    .small {
        font-size: 0.88rem;
    }
</style>
