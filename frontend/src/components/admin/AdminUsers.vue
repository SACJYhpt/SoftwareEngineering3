<template>
    <section>
        <!-- 依姓名、Email、系所搜尋，可再依單位與角色篩選 (ER-US-I01、I12) -->
        <form class="panel search" @submit.prevent="search(1)">
            <label class="grow">
                {{ $t('m_2990e991a238') }}
                <input v-model.trim="filters.q" type="search" maxlength="200" :placeholder="$tr('姓名、Email 或系所 (可部分比對)')" />
            </label>
            <label>
                {{ $t('m_4ce0ee8cc0b2') }}
                <select v-model="filters.unit_id">
                    <option value="">{{ $t('m_12558bf4bf6f') }}</option>
                    <option v-for="unit in units" :key="unit.id" :value="unit.id">{{ $tr(unit.name) }}{{ unit.is_active ? '' : $tr('（停用）') }}</option>
                </select>
            </label>
            <label>
                {{ $t('m_6b26695e4dce') }}
                <select v-model="filters.role">
                    <option value="">{{ $t('m_9adaf88c6d2c') }}</option>
                    <option v-for="(label, key) in ROLE_LABELS" :key="key" :value="key">{{ $tr(label) }}</option>
                </select>
            </label>
            <button class="btn" type="submit">{{ $t('m_0a4379b26417') }}</button>
        </form>

        <p v-if="message" :class="['alert', message.ok ? 'alert-ok' : 'alert-error']" role="status">{{ $tr(message.text) }}</p>
        <!-- The table stays on screen while it refreshes after a change, so the page does not jump. -->
        <p v-if="loading && !loaded" class="muted">{{ $t('m_c38b87dd6ecf') }}</p>
        <p v-else-if="error" class="alert alert-error">{{ $tr(error) }}</p>
        <p v-else-if="!loaded" class="muted empty">
            {{ $tr('請輸入條件或直接點擊「搜尋」查詢使用者（每次查詢皆會寫入系統稽核紀錄）。') }}
        </p>
        <template v-else>
            <p class="muted">{{ $tr('共 {0} 位使用者', [result.total]) }}</p>
            <div :class="['table-wrap', { refreshing: loading }]">
                <table class="table users">
                    <thead>
                        <tr><th>{{ $t('m_be4c2616b177') }}</th><th>Email</th><th>{{ $t('m_41ffd283547a') }}</th><th>{{ $t('m_ea41e30f72ec') }}</th><th>{{ $t('m_6b26695e4dce') }}</th><th class="units-col">{{ $tr('管理的單位 (ER-US-I02)') }}</th></tr>
                    </thead>
                    <tbody>
                        <tr v-for="user in result.items" :key="user.id">
                            <td>{{ user.name }}</td>
                            <td class="email">{{ user.email }}</td>
                            <td class="nowrap">
                                <div class="identity-cell">
                                    <span>{{ $tr(IDENTITY_LABELS[user.identity]) || '—' }}</span>
                                    <button
                                        class="btn btn-outline btn-small"
                                        type="button"
                                        :data-testid="`correct-identity-${user.id}`"
                                        :disabled="busy || correctingBusy"
                                        @click="openCorrectDialog(user)"
                                    >
                                        {{ $tr('更正身分別') }}
                                    </button>
                                </div>
                            </td>
                            <td>{{ user.department ? $tr(user.department.name) : '—' }}</td>
                            <td class="nowrap">{{ $tr(ROLE_LABELS[user.role]) }}</td>
                            <td class="units-col">
                                <span v-if="user.role === 'admin'" class="muted">{{ $tr('系統管理員不可透過此處變更') }}</span>
                                <template v-else>
                                    <div v-if="user.managed_units.length" class="chips">
                                        <span v-for="unit in user.managed_units" :key="unit.id" class="chip">
                                            {{ $tr(unit.name) }}
                                            <button type="button" :aria-label="$tr('取消 {0} 的管理資格', [$tr(unit.name)])" :disabled="busy" @click="revoke(user, unit)">✕</button>
                                        </span>
                                    </div>
                                    <div class="assign">
                                        <select v-model="assignChoice[user.id]" :aria-label="$tr('指派 {0} 管理的單位', [user.name])">
                                            <option value="">{{ $tr('指派單位…') }}</option>
                                            <option v-for="unit in assignable(user)" :key="unit.id" :value="unit.id">{{ $tr(unit.name) }}</option>
                                        </select>
                                        <button class="btn btn-outline btn-small" type="button" :disabled="!assignChoice[user.id] || busy" @click="assign(user)">{{ $tr('指派') }}</button>
                                    </div>
                                </template>
                            </td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <div class="pager">
                <button class="btn btn-outline btn-small" :disabled="page <= 1" @click="search(page - 1)">{{ $t('m_d1bf40b0d2ce') }}</button>
                <span>{{ $tr('第 {0} / {1} 頁', [page, pages]) }}</span>
                <button class="btn btn-outline btn-small" :disabled="page >= pages" @click="search(page + 1)">{{ $t('m_d44baa5198d4') }}</button>
            </div>
        </template>

        <IdentityCorrectDialog
            :open="Boolean(correctingUser)"
            :user="correctingUser"
            :units="units"
            :submitting="correctingBusy"
            :error-message="correctingError"
            @cancel="closeCorrectDialog"
            @confirm="submitIdentityCorrection"
        />
    </section>
</template>

<script setup>
    import { computed, onMounted, reactive, ref } from 'vue'
    import { request } from '../../api'
    import { auth, refreshUser } from '../../auth'
    import { IDENTITY_LABELS, ROLE_LABELS } from '../../format'
    import IdentityCorrectDialog from './IdentityCorrectDialog.vue'
    import { tr } from '../../i18n'

    const PAGE_SIZE = 20
    const filters = reactive({ q: '', unit_id: '', role: '' })
    const units = ref([])
    const result = ref({ items: [], total: 0 })
    const page = ref(1)
    const loading = ref(false)
    const loaded = ref(false)
    const error = ref('')
    const message = ref(null)
    const busy = ref(false)
    const assignChoice = reactive({})
    const correctingUser = ref(null)
    const correctingBusy = ref(false)
    const correctingError = ref('')

    const pages = computed(() => Math.max(1, Math.ceil(result.value.total / PAGE_SIZE)))

    function assignable(user) {
        const held = new Set(user.managed_units.map((unit) => unit.id))
        return units.value.filter((unit) => unit.is_active && !held.has(unit.id))
    }

    async function search(target = page.value) {
        loading.value = true
        error.value = ''
        try {
            const params = new URLSearchParams({ page: target, page_size: PAGE_SIZE })
            for (const [key, value] of Object.entries(filters)) {
                if (value) params.set(key, value)
            }
            result.value = await request(`/admin/users?${params}`)
            page.value = target
            loaded.value = true
            // Every row's selector starts at the placeholder; an unset value would render blank.
            for (const user of result.value.items) {
                if (assignChoice[user.id] === undefined) assignChoice[user.id] = ''
            }
        } catch (e) {
            error.value = e.message
        } finally {
            loading.value = false
        }
    }

    // Grants take effect on the user's next request (ER-US-I02).
    async function change(user, unit, assignIt) {
        const names = [user.name, tr(unit.name)]
        const question = assignIt
            ? tr('確定要指派「{0}」為「{1}」的活動管理者嗎？', names)
            : tr('確定要取消「{0}」為「{1}」的活動管理者嗎？', names)
        if (!window.confirm(question)) return
        busy.value = true
        message.value = null
        try {
            await request(`/admin/units/${unit.id}/managers/${user.id}`, { method: assignIt ? 'PUT' : 'DELETE' })
            message.value = {
                ok: true,
                text: assignIt
                    ? tr('已指派「{0}」在「{1}」的管理資格，下次操作時生效。', names)
                    : tr('已取消「{0}」在「{1}」的管理資格，下次操作時生效。', names),
            }
            assignChoice[user.id] = ''
            await search()
        } catch (e) {
            message.value = { ok: false, text: e.message }
        } finally {
            busy.value = false
        }
    }

    function assign(user) {
        const unit = units.value.find((item) => item.id === assignChoice[user.id])
        if (unit) change(user, unit, true)
    }

    function revoke(user, unit) {
        change(user, unit, false)
    }

    function openCorrectDialog(user) {
        correctingUser.value = user
        correctingError.value = ''
        message.value = null
    }

    function closeCorrectDialog() {
        if (correctingBusy.value) return
        correctingUser.value = null
        correctingError.value = ''
    }

    // Update the row in-place from the PATCH response so we don't trigger an extra
    // GET /admin/users call (which would write an extraneous user.search audit record).
    async function submitIdentityCorrection(payload) {
        const target = correctingUser.value
        if (!target || correctingBusy.value) return
        correctingBusy.value = true
        correctingError.value = ''
        try {
            const updated = await request(`/admin/users/${target.id}/identity`, {
                method: 'PATCH',
                body: payload,
            })
            result.value = {
                ...result.value,
                items: result.value.items.map((item) =>
                    item.id === target.id
                        ? {
                            ...item,
                            identity: updated.identity,
                            department: updated.department ?? item.department,
                            role: updated.role ?? item.role,
                        }
                        : item,
                ),
            }
            if (auth.user && target.id === auth.user.id) {
                await refreshUser()
            }
            message.value = {
                ok: true,
                text: tr('已將「{0}」的身分別更正為「{1}」，並寫入稽核紀錄。', [target.name, tr(IDENTITY_LABELS[updated.identity]) || updated.identity]),
            }
            correctingUser.value = null
        } catch (e) {
            correctingError.value = e.message
        } finally {
            correctingBusy.value = false
        }
    }

    // Do not auto-search on mount so opening /admin or switching to Audit Logs
    // does not write an unintended user.search audit log.
    onMounted(async () => {
        try {
            units.value = await request('/admin/units')
        } catch (e) {
            error.value = e.message
        }
    })
</script>

<style scoped>
    .search {
        display: flex;
        flex-wrap: wrap;
        align-items: end;
        gap: 12px;
        padding: 16px;
        margin-bottom: 16px;
    }
    .search label {
        display: grid;
        gap: 4px;
        font-weight: 600;
        font-size: 0.9rem;
    }
    .search .grow {
        flex: 1 1 240px;
    }
    .search input,
    .search select,
    .assign select {
        padding: 8px 10px;
        border: 1px solid var(--border);
        border-radius: 6px;
        background: #fff;
        min-width: 0;
    }
    .refreshing {
        opacity: 0.6;
        transition: opacity 0.15s;
    }
    .users .nowrap {
        white-space: nowrap;
    }
    .identity-cell {
        display: flex;
        align-items: center;
        gap: 8px;
    }
    .users .email {
        overflow-wrap: anywhere;
    }
    .users .units-col {
        min-width: 300px;
    }
    .chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-bottom: 6px;
    }
    .chip {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 2px 4px 2px 10px;
        border-radius: 999px;
        background: var(--info-bg);
        color: var(--info);
        font-size: 0.88rem;
    }
    .chip button {
        border: none;
        background: none;
        color: inherit;
        cursor: pointer;
    }
    .assign {
        display: flex;
        gap: 6px;
    }
    .assign select {
        flex: 1;
        min-width: 0;
    }
    .pager {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: 12px;
        margin-top: 12px;
    }
    .empty {
        padding: 32px 0;
        text-align: center;
    }
</style>
