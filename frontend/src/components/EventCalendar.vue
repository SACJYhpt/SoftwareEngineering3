<template>
    <section class="panel">
        <div class="controls">
            <button type="button" class="btn btn-outline btn-small" @click="move(-1)">{{ $t('m_89178a9ff79f') }}</button>
            <strong>{{ year }} / {{ String(month + 1).padStart(2, '0') }}</strong>
            <button type="button" class="btn btn-outline btn-small" @click="move(1)">{{ $t('m_f14d22cd8034') }}</button>
            <button type="button" class="btn btn-outline btn-small" @click="reset">{{ $t('m_4fde334f94f7') }}</button>
        </div>
        <p v-if="loading" class="muted">{{ $t('m_c38b87dd6ecf') }}</p>
        <p v-else-if="error" class="alert alert-error" role="alert">{{ $tr(error) }}</p>
        <div class="days">
            <strong v-for="w in [$tr('日'), $tr('一'), $tr('二'), $tr('三'), $tr('四'), $tr('五'), $tr('六')]" :key="w" class="weekday">{{ w }}</strong>
            <span v-for="n in firstDay" :key="'blank' + n"></span>
            <button
                v-for="d in days"
                :key="d"
                type="button"
                :data-testid="`calendar-day-${d}`"
                :class="['day-btn', { active: selected === d, 'has-events': dayCount(d) > 0 }]"
                @click="selected = d"
            >
                <span>{{ d }}</span>
                <small v-if="dayCount(d) > 0" class="day-count">{{ dayCount(d) }}</small>
            </button>
        </div>
        <template v-if="selected">
            <h3>{{ year }}-{{ String(month + 1).padStart(2, '0') }}-{{ String(selected).padStart(2, '0') }}</h3>
            <p v-if="items(selected).length === 0" class="muted">{{ $t('m_5b2e95dcaf65') }}</p>
            <div v-else class="calendar-events">
                <EventCard v-for="e in items(selected)" :key="e.id" :event="e" />
            </div>
        </template>
    </section>
</template>

<script setup>
    import { computed, ref, watch } from 'vue'
    import { request } from '../api'
    import EventCard from './EventCard.vue'

    const props = defineProps({
        filters: { type: Object, default: () => ({}) },
    })

    const ALLOWED_FILTERS = ['q', 'type', 'unit_id', 'open_only', 'include_past']
    const BOOLEAN_FILTERS = new Set(['open_only', 'include_past'])

    const now = new Date()
    const year = ref(now.getFullYear())
    const month = ref(now.getMonth())
    const selected = ref(null)
    const dayBuckets = ref([])
    const loading = ref(false)
    const error = ref('')

    const firstDay = computed(() => new Date(year.value, month.value, 1).getDay())
    const days = computed(() => new Date(year.value, month.value + 1, 0).getDate())

    const bucketMap = computed(() => {
        const map = new Map()
        for (const entry of dayBuckets.value) {
            if (entry && typeof entry.date === 'string') {
                const list = Array.isArray(entry.events) ? entry.events : []
                const count = typeof entry.count === 'number' ? entry.count : list.length
                map.set(entry.date, { count, events: list })
            }
        }
        return map
    })

    function dateKey(day) {
        return `${year.value}-${String(month.value + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
    }

    function dayCount(day) {
        return day ? (bucketMap.value.get(dateKey(day))?.count ?? 0) : 0
    }

    function items(day) {
        return day ? (bucketMap.value.get(dateKey(day))?.events ?? []) : []
    }

    function move(delta) {
        const next = new Date(year.value, month.value + delta, 1)
        year.value = next.getFullYear()
        month.value = next.getMonth()
        selected.value = null
    }

    function reset() {
        year.value = now.getFullYear()
        month.value = now.getMonth()
        selected.value = null
    }

    function buildCalendarParams() {
        const params = new URLSearchParams({
            year: String(year.value),
            month: String(month.value + 1),
        })
        const source = props.filters || {}
        for (const key of ALLOWED_FILTERS) {
            const raw = source[key]
            if (raw === '' || raw === null || raw === undefined || raw === false) continue
            if (BOOLEAN_FILTERS.has(key)) {
                if (raw === true || raw === 'true' || raw === '1' || raw === 1) {
                    params.set(key, 'true')
                }
            } else {
                const text = String(raw).trim()
                if (text) params.set(key, text)
            }
        }
        return params
    }

    let seq = 0
    watch(
        () => [year.value, month.value, JSON.stringify(props.filters || {})],
        async () => {
            const id = ++seq
            loading.value = true
            dayBuckets.value = []
            error.value = ''
            try {
                const params = buildCalendarParams()
                const data = await request(`/events/calendar?${params}`, { guestRetry: true })
                if (id === seq) {
                    dayBuckets.value = Array.isArray(data) ? data : []
                }
            } catch (e) {
                if (id === seq) error.value = e.message
            } finally {
                if (id === seq) loading.value = false
            }
        },
        { immediate: true },
    )
</script>

<style scoped>
    .controls {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
        align-items: center;
    }
    .days {
        display: grid;
        grid-template-columns: repeat(7, minmax(0, 1fr));
        gap: 4px;
        margin: 12px 0;
    }
    .weekday {
        text-align: center;
        padding: 4px 0;
        color: var(--muted);
    }
    .day-btn {
        min-width: 0;
        min-height: 52px;
        padding: 6px 4px;
        border: 1px solid var(--border);
        border-radius: 6px;
        background: var(--surface);
        cursor: pointer;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 2px;
    }
    .day-btn.has-events {
        border-color: var(--brand);
        font-weight: 600;
    }
    .day-btn.active {
        background: var(--info-bg);
        border-color: var(--brand);
        color: var(--brand);
    }
    .day-count {
        display: inline-block;
        padding: 0 6px;
        border-radius: 999px;
        background: var(--brand);
        color: #fff;
        font-size: 0.75rem;
        line-height: 1.4;
    }
    .calendar-events {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(min(100%, 260px), 1fr));
        gap: 16px;
    }
</style>