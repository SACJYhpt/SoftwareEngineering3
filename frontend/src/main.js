import { createApp } from 'vue'
import './style.css'
import { i18n, tr } from './i18n'
import App from './App.vue'
import router from './router'

const app = createApp(App)
app.use(router)
app.use(i18n)
app.config.globalProperties.$tr = tr
app.mount('#app')