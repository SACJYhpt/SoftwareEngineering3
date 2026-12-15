import { createI18n } from 'vue-i18n'
import zh from './zh-TW.json'
import en from './en.json'
const normalize = v => v === 'en' || v === 'en-US' ? 'en' : 'zh-TW'
export function guestLocale(){ try { return normalize(localStorage.getItem('ntou-locale')) } catch { return 'zh-TW' } }
export const i18n = createI18n({legacy:false,locale:guestLocale(),fallbackLocale:'zh-TW',messages:{'zh-TW':zh,en}})
export const locale = i18n.global.locale
export function applyLocale(value){ locale.value=normalize(value); if(typeof document!=='undefined') document.documentElement.lang=locale.value }
export function saveGuestLocale(value){try{localStorage.setItem('ntou-locale',normalize(value))}catch{}}
export function tr(text){const key=Object.keys(zh).find(k=>zh[k]===text);return key?i18n.global.t(key):text}
export function errorText(code,message){if(locale.value!=='en')return message;return i18n.global.te('errors.'+code,'en')?i18n.global.t('errors.'+code):tr(message)}
applyLocale(locale.value)

export const localizedBackend = import.meta.env.VITE_B16_BACKEND === "true"
