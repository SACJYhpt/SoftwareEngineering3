<template><section><p>{{ location }}</p><a :href="url" target="_blank" rel="noopener noreferrer">在 Google 地圖開啟</a><iframe v-if="key && coords && !failed" v-show="loaded" :src="embed" title="活動地圖" @load="loaded=true" @error="failed=true" style="width:100%;height:clamp(220px,40vw,360px);border:0"></iframe></section></template>
<script setup>
import {computed,ref,watch,onUnmounted} from 'vue'
const props=defineProps({location:String,latitude:Number,longitude:Number})
const key=import.meta.env.VITE_GOOGLE_MAPS_KEY
const coords=computed(()=>Number.isFinite(props.latitude)&&Number.isFinite(props.longitude)?`${props.latitude},${props.longitude}`:'')
const url=computed(()=>`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coords.value||props.location||'')}`)
const embed=computed(()=>`https://www.google.com/maps/embed/v1/view?key=${encodeURIComponent(key||'')}&center=${coords.value}&zoom=16`)
const loaded=ref(false),failed=ref(false);let timer
watch(embed,()=>{loaded.value=false;failed.value=false;clearTimeout(timer);timer=setTimeout(()=>{if(!loaded.value)failed.value=true},8000)},{immediate:true});onUnmounted(()=>clearTimeout(timer))
</script>
