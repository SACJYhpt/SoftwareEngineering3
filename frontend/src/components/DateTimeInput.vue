<template>
    <!-- 日期＋24 小時制時間；瀏覽器內建的 datetime-local 會依系統語言顯示上午／下午，容易選錯 -->
    <div class="datetime">
        <input :id="id" v-model="date" type="date" max="9999-12-31" @change="update" />
        <select :id="`${id}-hour`" v-model="hour" :aria-label="$tr('{0}：時（24 小時制）', [label])" @change="onHour" @keydown="typeDigit($event, HOURS)">
            <option disabled value="">{{ $tr('時') }}</option>
            <option v-for="item in HOURS" :key="item" :value="item">{{ item }}</option>
        </select>
        <span aria-hidden="true">:</span>
        <select :id="`${id}-minute`" v-model="minute" :aria-label="$tr('{0}：分', [label])" @change="update" @keydown="typeDigit($event, MINUTES)">
            <option disabled value="">{{ $tr('分') }}</option>
            <option v-for="item in MINUTES" :key="item" :value="item">{{ item }}</option>
        </select>
    </div>
</template>

<script setup>
    import { ref, watch } from 'vue'

    defineProps({
        id: { type: String, required: true },
        label: { type: String, required: true },
    })
    // "2030-01-12T16:05" in Taiwan time, or '' until date, hour and minute are all chosen.
    const model = defineModel({ type: String, default: '' })

    const range = (count) => Array.from({ length: count }, (_, n) => String(n).padStart(2, '0'))
    const HOURS = range(24)
    const MINUTES = range(60)

    const date = ref('')
    const hour = ref('')
    const minute = ref('')

    const combined = () => (date.value && hour.value && minute.value ? `${date.value}T${hour.value}:${minute.value}` : '')

    function update() {
        model.value = combined()
    }

    function onHour() {
        if (!minute.value) minute.value = '00'
        update()
    }

    // Browsers treat a repeated key as "next option", so typing 00 would give 01. Read digits as a number instead.
    let typed = { target: null, digit: '', at: 0 }
    function typeDigit(event, choices) {
        if (!/^\d$/.test(event.key) || event.ctrlKey || event.altKey || event.metaKey) return
        event.preventDefault()
        const continues = typed.target === event.target && typed.digit && Date.now() - typed.at < 1500
        const pair = typed.digit + event.key
        const second = continues && choices.includes(pair)
        typed = { target: event.target, digit: second ? '' : event.key, at: Date.now() }
        event.target.value = second ? pair : `0${event.key}`
        event.target.dispatchEvent(new Event('change', { bubbles: true }))
    }

    // Follow changes from the parent, but keep a partly filled field as it is.
    watch(model, (value) => {
        if ((value || '') === combined()) return
        const [, d = '', h = '', m = ''] = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})/.exec(value || '') || []
        date.value = d
        hour.value = h
        minute.value = m
    }, { immediate: true })
</script>

<style scoped>
    .datetime {
        display: flex;
        align-items: center;
        gap: 6px;
    }
    .datetime input {
        flex: 1 1 130px;
        min-width: 0;
        width: auto;
    }
    .datetime select {
        flex: 0 0 auto;
        width: auto;
        padding-left: 8px;
        padding-right: 4px;
    }
</style>
