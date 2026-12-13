<template><div><p>地圖座標（選填）</p><div ref="host" v-show="ready" style="height:240px;width:100%"></div><p v-if="!ready">地圖未載入，仍可使用文字地點送出。</p><p v-if="point">{{point.lat}}, {{point.lng}} <button type="button" @click="clear">清除</button></p><p class="muted">目前後端不支援儲存座標，選取僅供預覽。</p></div></template>
<script setup>
import {ref,onMounted,onUnmounted} from 'vue'
const host=ref(null),ready=ref(false),point=ref(null);let marker,listener,active=true
function clear(){point.value=null;marker?.setMap(null)}
onMounted(async()=>{const key=import.meta.env.VITE_GOOGLE_MAPS_KEY;if(!key)return;try{if(!window.google?.maps){await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src=`https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(key)}`;s.onload=resolve;s.onerror=reject;document.head.append(s);setTimeout(reject,8000)})}if(!active)return;const map=new google.maps.Map(host.value,{center:{lat:25.15,lng:121.77},zoom:14});ready.value=true;listener=map.addListener('click',e=>{clear();point.value=e.latLng.toJSON();marker=new google.maps.Marker({map,position:point.value})})}catch{ready.value=false}});onUnmounted(()=>{active=false;listener?.remove();clear()})
</script>
