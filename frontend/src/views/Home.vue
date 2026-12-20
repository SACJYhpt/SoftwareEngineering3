<template>
    <main class="page">
        <p v-if="route.query.deleted" class="alert alert-ok">{{ $t('m_898fe83ff490') }}</p>
        <header class="hero-banner">
            <h1>{{ $t('m_57fc3abb3ae9') }}</h1>
            <p>{{ $t('m_14ab78f17c5e') }}</p>
        </header>

        <!-- 關鍵字、類型、日期可組合使用 (ER-US-B04、B05) -->
        <form class="panel filters" :aria-label="$t('m_6a3bbfcbe5ea')" @submit.prevent="search">
            <div class="search-row">
                <input v-model.trim="filters.q" type="search" maxlength="200" :placeholder="$t('m_db167c72c4e0')" :aria-label="$t('m_2990e991a238')" />
                <button class="btn" type="submit">{{ $t('m_0a4379b26417') }}</button>
            </div>
            <div class="filter-row">
                <label><span><input type="checkbox" v-model="filters.open_only" true-value="true" false-value="" /> {{ $t('m_6bb7617760ea') }}</span></label>
                <label><span><input type="checkbox" v-model="filters.include_past" true-value="true" false-value="" /> {{ $t('m_555f55458a6e') }}</span></label>
                <button type="button" class="btn btn-outline" @click="calendar = !calendar">{{ calendar ? $t('m_fccc413b657b') : $t('m_a2090c371243') }}</button>
                <label>
                    {{ $t('m_c95fdf183d1c') }}
                    <select v-model="filters.type">
                        <option value="">{{ $t('m_e60f5834f6e8') }}</option>
                        <option v-for="item in types" :key="item.id" :value="item.name">{{ $tr(item.name) }}</option>
                    </select>
                </label>
                <label>
                    {{ $t('m_7fd7a227e9ce') }}
                    <input v-model="filters.date_from" type="date" />
                </label>
                <label>
                    {{ $t('m_27eefa5237a0') }}
                    <input v-model="filters.date_to" type="date" />
                </label>
                <button class="btn btn-outline" type="button" :disabled="!hasFilters" @click="clearFilters">{{ $t('m_7273051d9906') }}</button>
            </div>
        </form>

        <EventCalendar v-if="calendar" :filters="filters" />
        <template v-else>
        <p v-if="loading" class="muted">{{ $t('m_c38b87dd6ecf') }}</p>
        <div v-else-if="error" class="alert alert-error">
            {{ $tr(error) }} <button class="btn btn-outline" @click="search">{{ $t('m_0c9157b5bfac') }}</button>
        </div>
        <p v-else-if="events.length === 0" class="muted empty">
            {{ hasFilters ? $t('m_8a1eecc452df') : $t('m_5f190de3106e') }}
        </p>
        <template v-else>
            <div class="event-grid">
                <EventCard v-for="event in events" :key="event.id" :event="event" />
            </div>
            <div class="more">
                <p class="muted">{{ $tr('已顯示 {0} / {1} 個活動', [events.length, total]) }}</p>
                <button v-if="events.length < total" class="btn btn-outline" :disabled="loadingMore" @click="loadMore">
                    {{ loadingMore ? $t('m_c38b87dd6ecf') : $t('m_0ff983d5aa98') }}
                </button>
                <p v-if="moreError" class="alert alert-error">{{ moreError }}</p>
            </div>
        </template>
    </template>
    </main>
</template>

<script setup>
    import { computed, onMounted, reactive, ref, watch } from 'vue'
    import { useRoute, useRouter } from 'vue-router'
    import { request } from '../api'
    import EventCard from '../components/EventCard.vue'
    import EventCalendar from '../components/EventCalendar.vue'
    import { tr } from '../i18n'
    const calendar = ref(false)

    const PAGE_SIZE = 30
    const EMPTY = { q: '', type: '', date_from: '', date_to: '', open_only: '', include_past: '' }
    const route = useRoute()
    const router = useRouter()

    const BOOLEAN_FILTERS = new Set(['open_only', 'include_past'])

    function normalizeBooleanQuery(value) {
        return value === 'true' || value === '1' ? 'true' : ''
    }

    // The search conditions live in the URL (?q=&type=&date_from=&date_to=&open_only=&include_past=),
    // so a refreshed or shared link shows the same results (ER-US-B05, B06, B14).
    function filtersFromQuery(query) {
        const result = { ...EMPTY }
        for (const key of Object.keys(EMPTY)) {
            const value = query[key]
            if (typeof value === 'string') {
                result[key] = BOOLEAN_FILTERS.has(key)
                    ? normalizeBooleanQuery(value)
                    : key === 'q' ? value.trim().slice(0, 200) : value
            }
        }
        return result
    }

    const filters = reactive(filtersFromQuery(route.query))
    const types = ref([])
    const events = ref([])
    const total = ref(0)
    const loading = ref(true)
    const loadingMore = ref(false)
    const error = ref('')
    const moreError = ref('')
    let searchId = 0

    const hasFilters = computed(() => Object.values(filters).some(Boolean))

    function query(offset) {
        const params = new URLSearchParams({ limit: PAGE_SIZE, offset })
        for (const [key, value] of Object.entries(filters)) {
            if (!value) continue
            params.set(key, BOOLEAN_FILTERS.has(key) ? 'true' : value)
        }
        return `/events?${params}`
    }

    async function search() {
        if (filters.date_from && filters.date_to && filters.date_from > filters.date_to) {
            error.value = tr('開始日期不可晚於結束日期')
            events.value = []
            loading.value = false
            return
        }
        syncUrl()
        const current = ++searchId
        loading.value = true
        error.value = ''
        moreError.value = ''
        try {
            const page = await request(query(0), { withTotal: true, guestRetry: true })
            if (current !== searchId) return // a newer search has started
            events.value = page.data
            total.value = page.total
        } catch (e) {
            if (current === searchId) error.value = e.message
        } finally {
            if (current === searchId) loading.value = false
        }
    }

    async function loadMore() {
        loadingMore.value = true
        moreError.value = ''
        try {
            const page = await request(query(events.value.length), { withTotal: true, guestRetry: true })
            // Skip events already shown, in case the list shifted between requests.
            const seen = new Set(events.value.map((event) => event.id))
            events.value = events.value.concat(page.data.filter((event) => !seen.has(event.id)))
            total.value = page.total
        } catch (e) {
            moreError.value = e.message
        } finally {
            loadingMore.value = false
        }
    }

    function clearFilters() {
        Object.assign(filters, EMPTY)
    }

    function sameAsUrl(values) {
        return Object.keys(EMPTY).every((key) => {
            const urlVal = BOOLEAN_FILTERS.has(key) ? normalizeBooleanQuery(route.query[key] || '') : (route.query[key] || '')
            return urlVal === values[key]
        })
    }

    function syncUrl() {
        if (sameAsUrl(filters)) return
        const query = {}
        for (const [key, value] of Object.entries(filters)) {
            if (value) query[key] = value
        }
        router.replace({ query })
    }

    // Back / forward between searches restores that search's conditions.
    watch(() => route.query, (query) => {
        if (route.path !== '/') return
        const next = filtersFromQuery(query)
        if (Object.keys(EMPTY).some((key) => next[key] !== filters[key])) {
            const keywordChanged = next.q !== filters.q
            Object.assign(filters, next)
            // Type, date and cleared-keyword changes trigger their own watchers; a new keyword does not.
            if (keywordChanged && next.q) search()
        }
    })

    // Type and dates apply as soon as they change; the keyword applies on 搜尋 / Enter.
    watch(() => [filters.type, filters.date_from, filters.date_to, filters.open_only, filters.include_past], search)
    watch(() => filters.q, (value) => {
        if (!value) search()
    })

    onMounted(async () => {
        try {
            types.value = await request('/event-types', { withAuth: false })
        } catch {
            // The list still works without the type filter.
        }
        await search()
    })
</script>

<style scoped>
    .filter-row input[type="checkbox"] { width: auto; }
    .hero-banner {
        background-color: var(--brand);
        color: white;
        padding: 32px 20px;
        border-radius: 10px;
        text-align: center;
        margin-bottom: 20px;
    }
    .hero-banner h1 {
        color: white;
        margin: 0 0 8px;
        font-size: clamp(1.4rem, 4vw, 2rem);
    }
    .hero-banner p {
        margin: 0;
        opacity: 0.9;
    }
    .filters {
        margin-bottom: 24px;
        padding: 16px;
    }
    .search-row {
        display: flex;
        gap: 8px;
    }
    .search-row .btn {
        white-space: nowrap;
        flex-shrink: 0;
    }
    .search-row input,
    .filter-row input,
    .filter-row select {
        width: 100%;
        min-width: 0;
        padding: 9px 10px;
        border: 1px solid var(--border);
        border-radius: 6px;
        background: #fff;
    }
    .filter-row {
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 160px), 1fr));
        align-items: end;
        gap: 12px;
        margin-top: 12px;
    }
    .filter-row label {
        display: grid;
        gap: 4px;
        font-size: 0.9rem;
        font-weight: 600;
    }
    .event-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
        gap: 20px;
    }
    .more {
        display: flex;
        flex-direction: column;
        align-items: center;
        gap: 8px;
        margin-top: 24px;
    }
    .more p {
        margin: 0;
    }
    .empty {
        text-align: center;
        padding: 40px 0;
    }
</style>
