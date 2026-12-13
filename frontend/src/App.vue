<template>
    <div class="app-container">
        <Navbar />
        <IdleLogoutDialog v-if="auth.token && seconds > 0 && seconds <= 60" :seconds="seconds" :error="idleError" @continue="keepalive" />
        <GradeConfirmDialog v-if="auth.user?.identity==='student' && auth.user?.grade_confirmation_required" />
        <!-- 根據網址切換頁面 -->
        <router-view />
    </div>
</template>

<script setup>
    import {auth,clearSession,replaceToken} from './auth'
    import {request} from './api'
    import {ref,onMounted,onUnmounted} from 'vue'
    import {useRouter} from 'vue-router'
    import IdleLogoutDialog from './components/IdleLogoutDialog.vue'
    const router=useRouter(),seconds=ref(Infinity),idleError=ref('');let timer,last=0,sent=0,busy=false
    const activityKey=()=>`ntou-activity-${auth.user?.id}`
    function activity(){if(!auth.token)return;last=Date.now();try{localStorage.setItem(activityKey(),String(last))}catch{}}
    function end(broadcast=true){const path=router.currentRoute.value.fullPath;clearSession(broadcast);router.replace({path:'/login',query:{idle:'1',redirect:path}})}
    function timeout(){end()}
    function storage(e){if(!auth.token)return;if(e.key===activityKey())last=Math.max(last,Number(e.newValue)||0);if(e.key===`ntou-logout-${auth.user?.id}`){clearSession(false);router.replace('/login')}}
    async function keepalive(){if(busy||!auth.token)return;busy=true;idleError.value='';const token=auth.token;try{const result=await request('/auth/keepalive',{method:'POST'});if(auth.token===token){replaceToken(result);sent=last}}catch(e){if(auth.token===token)idleError.value=e.status===404||e.status===405?'目前後端尚未提供延長登入 API。':e.message}finally{busy=false}}
    let minute=0;function tick(){if(!auth.token){seconds.value=Infinity;return}seconds.value=auth.expiresAt?Math.ceil((auth.expiresAt-Date.now())/1000):Infinity;if(seconds.value<=0){end();return}if(Date.now()-minute>=60000){minute=Date.now();if(last>sent){sent=last;keepalive()}}}
    const inputs=['click','keydown','touchstart','scroll'];onMounted(()=>{inputs.forEach(e=>window.addEventListener(e,activity,{passive:true,capture:true}));window.addEventListener('storage',storage);window.addEventListener('ntou-idle-timeout',timeout);timer=setInterval(tick,1000)});onUnmounted(()=>{clearInterval(timer);inputs.forEach(e=>window.removeEventListener(e,activity,true));window.removeEventListener('storage',storage);window.removeEventListener('ntou-idle-timeout',timeout)})
    import GradeConfirmDialog from './components/GradeConfirmDialog.vue'
    import Navbar from './components/Navbar.vue'
</script>
