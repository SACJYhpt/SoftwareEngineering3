<template>
    <!-- 活動地點座標，選填：在地圖點選或直接輸入 (ER-US-B12) -->
    <div class="map-picker">
        <span class="group-label">{{ $tr('地圖位置') }}</span>
        <p class="hint">
            {{ showMap ? $tr('選填。點選地圖設定活動位置，也可以直接輸入經緯度。') : $tr('選填。可輸入經緯度設定活動位置。') }}
        </p>
        <div v-if="showMap" ref="mapEl" class="map" data-testid="map-canvas"></div>
        <p v-if="failed" class="hint" role="status">{{ $tr('地圖載入失敗，可直接輸入經緯度，或留空照常送出表單。') }}</p>
        <div class="coords">
            <label>
                {{ $tr('緯度') }}
                <input v-model.trim="form.latitude" inputmode="decimal" placeholder="25.150300" data-testid="latitude" />
            </label>
            <label>
                {{ $tr('經度') }}
                <input v-model.trim="form.longitude" inputmode="decimal" placeholder="121.775300" data-testid="longitude" />
            </label>
            <button v-if="form.latitude || form.longitude" class="btn btn-outline btn-small" type="button" @click="clear">
                {{ $t('m_7b15e5e8e7bd') }}
            </button>
        </div>
    </div>
</template>

<script setup>
    import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
    import { parseCoordinates } from '../eventForm'
    import { MAPS_KEY, loadMaps } from '../maps'

    const props = defineProps({ form: { type: Object, required: true } })
    const CAMPUS = { lat: 25.1503, lng: 121.7753 }

    const mapEl = ref(null)
    const failed = ref(false)
    const showMap = computed(() => Boolean(MAPS_KEY) && !failed.value)
    let maps = null
    let map = null
    let marker = null
    let listener = null
    let alive = true

    function position() {
        const coords = parseCoordinates(props.form)
        return coords ? { lat: coords.latitude, lng: coords.longitude } : null
    }

    function showMarker() {
        const point = position()
        marker?.setMap(null)
        marker = point ? new maps.Marker({ map, position: point }) : null
    }

    function clear() {
        props.form.latitude = ''
        props.form.longitude = ''
    }

    watch(() => [props.form.latitude, props.form.longitude], () => {
        if (!map) return
        showMarker()
        const point = position()
        if (point && !map.getBounds()?.contains(point)) map.setCenter(point)
    })

    onMounted(async () => {
        if (!MAPS_KEY) return
        // Google calls this when the key is wrong or not allowed for this site.
        window.gm_authFailure = () => { failed.value = true }
        try {
            maps = await loadMaps()
            if (!alive || !mapEl.value) return
            map = new maps.Map(mapEl.value, { center: position() || CAMPUS, zoom: 16 })
            listener = map.addListener('click', (e) => {
                props.form.latitude = e.latLng.lat().toFixed(6)
                props.form.longitude = e.latLng.lng().toFixed(6)
            })
            showMarker()
        } catch {
            failed.value = true
        }
    })

    onUnmounted(() => {
        alive = false
        listener?.remove()
    })
</script>

<style scoped>
    .map-picker {
        margin: 12px 0;
    }
    .group-label {
        font-weight: 600;
    }
    .map {
        width: 100%;
        height: 260px;
        margin: 8px 0;
        border: 1px solid var(--border);
        border-radius: 6px;
    }
    .coords {
        display: flex;
        flex-wrap: wrap;
        align-items: end;
        gap: 12px;
    }
    .coords label {
        display: grid;
        gap: 4px;
        flex: 1 1 140px;
    }
</style>
