<template>
    <!-- 文字地址永遠顯示；有座標且地圖可用時才嵌入地圖 (ER-US-B12) -->
    <div>
        {{ event.location }}
        <p>
            <a :href="link" target="_blank" rel="noopener noreferrer">{{ $t('m_fea9655f3fd7') }}</a>
        </p>
        <iframe v-if="src && !failed" v-show="loaded" :src="src" :title="$tr('活動地圖')"
                referrerpolicy="no-referrer-when-downgrade" @load="loaded = true" @error="failed = true"></iframe>
    </div>
</template>

<script setup>
    import { computed, onUnmounted, ref, watch } from 'vue'
    import { MAPS_KEY } from '../maps'

    const props = defineProps({ event: { type: Object, required: true } })
    const loaded = ref(false)
    const failed = ref(false)
    let timer

    const coords = computed(() => (props.event.latitude != null && props.event.longitude != null
        ? `${props.event.latitude},${props.event.longitude}`
        : ''))
    const link = computed(() => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coords.value || props.event.location)}`)
    const src = computed(() => (coords.value && MAPS_KEY
        ? `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(MAPS_KEY)}&q=${encodeURIComponent(coords.value)}`
        : ''))

    watch(src, () => {
        clearTimeout(timer)
        loaded.value = false
        failed.value = false
        if (src.value) {
            timer = setTimeout(() => {
                if (!loaded.value) failed.value = true
            }, 8000)
        }
    }, { immediate: true })
    onUnmounted(() => clearTimeout(timer))
</script>

<style scoped>
    iframe {
        width: 100%;
        height: 280px;
        border: 0;
    }
    @media (max-width: 480px) {
        iframe {
            height: 200px;
        }
    }
</style>
