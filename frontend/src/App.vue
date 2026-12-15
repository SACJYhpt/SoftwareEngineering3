<template>
    <div class="app-container">
        <Navbar />
        <GradeConfirmDialog />
        <IdleLogoutDialog />
        <!-- 根據網址切換頁面 -->
        <router-view />
    </div>
</template>

<script setup>
    import Navbar from './components/Navbar.vue'
    import IdleLogoutDialog from './components/IdleLogoutDialog.vue'
    import GradeConfirmDialog from './components/GradeConfirmDialog.vue'
</script>
