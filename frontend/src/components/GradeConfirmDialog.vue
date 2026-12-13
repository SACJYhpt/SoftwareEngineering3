<template><dialog open class="panel" style="position:fixed;top:20%;z-index:1000;max-width:90%"><h2>確認目前年級</h2><select v-model="grade"><option v-for="g in GRADES" :key="g.value" :value="g.value">{{g.label}}</option></select><p v-if="error" role="alert">{{error}}</p><button class="btn" :disabled="busy||!grade" @click="submit">確認</button></dialog></template>
<script setup>
import {ref} from 'vue';import {auth,refreshUser} from '../auth';import {request} from '../api';import {GRADES} from '../format';const grade=ref(auth.user?.grade),error=ref(''),busy=ref(false);async function submit(){busy.value=true;try{await request('/me/grade-confirmation',{method:'POST',body:{grade:Number(grade.value)}});await refreshUser()}catch(e){error.value=e.message}finally{busy.value=false}}
</script>
