<template>
    <!-- 閒置即將逾時的提示；期限由伺服器登入時提供 (ER-US-A06) -->
    <div v-if="warning" class="dialog-backdrop" role="presentation">
        <section class="dialog panel" role="alertdialog" aria-modal="true" aria-labelledby="idle-title">
            <h2 id="idle-title">{{ $t('m_a6f6a25cda23') }}</h2>
            <p>{{ $t('idleCountdown', { seconds: remaining }) }}</p>
            <p v-if="error" class="alert alert-error" role="alert">{{ $tr(error) }}</p>
            <button class="btn" type="button" :disabled="busy" @click="stay">{{ $t('m_ba51d1e247e3') }}</button>
        </section>
    </div>
</template>

<script setup>
    import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
    import { useRouter } from 'vue-router'
    import { request } from '../api'
    import { auth, clearSession, replaceToken } from '../auth'

    const REPORT_INTERVAL_MS = 60000
    const ACTIVITY_EVENTS = ['click', 'keydown', 'touchstart', 'scroll']

    const router = useRouter()
    const remaining = ref(Infinity)
    const error = ref('')
    const busy = ref(false)
    const warning = computed(() => Boolean(auth.token) && remaining.value > 0 && remaining.value <= (auth.idleWarning || 60))

    let last = Date.now() // last activity in any tab of this browser
    let reported = 0 // activity time the server already knows about
    let expiring = false
    let secondTimer
    let reportTimer

    const storageKey = () => `ntou-idle-${auth.user?.id}`

    function activity() {
        if (!auth.token) return
        last = Date.now()
        try {
            localStorage.setItem(storageKey(), String(last))
        } catch {
            // Storage may be blocked; other tabs then count on their own.
        }
        // The server's own limit is seconds away here, so do not wait for the next report.
        if (warning.value) keepalive()
    }

    function stay() {
        activity()
        return keepalive()
    }

    async function expire() {
        if (expiring) return
        expiring = true
        const redirect = router.currentRoute.value.fullPath
        try {
            // Revoke the token too: background requests may have kept the server session alive.
            if (auth.token) await request('/auth/logout', { method: 'POST' })
        } catch {
            // Already expired on the server, or offline: the local logout below still applies.
        } finally {
            clearSession()
            expiring = false
            router.replace({ path: '/login', query: { idle: '1', redirect } })
        }
    }

    async function keepalive() {
        if (!auth.token || busy.value) return
        busy.value = true
        const token = auth.token
        const reporting = last
        try {
            const result = await request('/auth/keepalive', { method: 'POST' })
            if (auth.token === token && result?.access_token) replaceToken(result)
            reported = reporting
            error.value = ''
            tick()
        } catch (e) {
            if (e.code !== 'SESSION_IDLE_TIMEOUT') error.value = e.message
        } finally {
            busy.value = false
        }
    }

    function tick() {
        if (!auth.token || !auth.idleTimeout) {
            remaining.value = Infinity
            return
        }
        try {
            last = Math.max(last, Number(localStorage.getItem(storageKey())) || 0)
        } catch {
            // ignore
        }
        remaining.value = Math.max(0, Math.ceil(auth.idleTimeout - (Date.now() - last) / 1000))
        if (!remaining.value) expire()
    }

    onMounted(() => {
        ACTIVITY_EVENTS.forEach((name) => window.addEventListener(name, activity, { passive: true, capture: true }))
        window.addEventListener('ntou-idle-timeout', expire)
        secondTimer = setInterval(tick, 1000)
        reportTimer = setInterval(() => {
            if (last > reported) keepalive()
        }, REPORT_INTERVAL_MS)
    })

    onUnmounted(() => {
        ACTIVITY_EVENTS.forEach((name) => window.removeEventListener(name, activity, true))
        window.removeEventListener('ntou-idle-timeout', expire)
        clearInterval(secondTimer)
        clearInterval(reportTimer)
    })

    watch(() => auth.user?.id, () => {
        last = reported = Date.now()
        remaining.value = Infinity
        error.value = ''
    })
</script>

<style scoped>
    .dialog-backdrop {
        position: fixed;
        inset: 0;
        z-index: 400;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 16px;
        background: rgba(0, 0, 0, 0.45);
    }
    .dialog {
        width: min(100%, 420px);
    }
    .dialog h2 {
        margin-top: 0;
    }
</style>
