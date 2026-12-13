<template><dialog open class="panel" style="position:fixed;top:20%;z-index:1001;max-width:90%"><h2>即將自動登出</h2><p>剩餘 {{seconds}} 秒</p><p v-if="error" role="alert">{{error}}</p><button class="btn" @click="$emit('continue')">繼續使用</button></dialog></template>
<script setup>defineProps({seconds:Number,error:String});defineEmits(['continue'])</script>
