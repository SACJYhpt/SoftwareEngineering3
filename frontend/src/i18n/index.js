import { createI18n } from 'vue-i18n'
import zh from './zh-TW.json'
import en from './en.json'

const normalize = (value) => (value === 'en' || value === 'en-US' ? 'en' : 'zh-TW')

export function guestLocale() {
  try {
    return normalize(localStorage.getItem('ntou-locale'))
  } catch {
    return 'zh-TW'
  }
}

export const i18n = createI18n({
  legacy: false,
  locale: guestLocale(),
  fallbackLocale: 'zh-TW',
  messages: { 'zh-TW': zh, en },
})
export const locale = i18n.global.locale

export function applyLocale(value) {
  locale.value = normalize(value)
  if (typeof document !== 'undefined') document.documentElement.lang = locale.value
}

export function saveGuestLocale(value) {
  try {
    localStorage.setItem('ntou-locale', normalize(value))
  } catch {
    // Storage may be blocked; the choice then lasts for this page only.
  }
}

// Chinese source text -> message key, so pages can pass the Chinese text to tr() and read naturally.
const KEY_BY_TEXT = new Map(Object.entries(zh).filter(([, text]) => typeof text === 'string').map(([key, text]) => [text, key]))

// Labels the backend builds with a number in them, e.g. my_registration_status.
const SERVER_TEXT = [
  [/^候補第 (\d+) 位$/, '候補第 {0} 位'],
  [/^已加入候補，目前第 (\d+) 位$/, '已加入候補，目前第 {0} 位'],
]

// Translates Chinese source text; {0}, {1}… are filled from params. Text without an entry
// (event names, organizer content) is returned unchanged.
export function tr(text, params) {
  if (typeof text !== 'string') return text
  const key = KEY_BY_TEXT.get(text)
  if (key) return i18n.global.t(key, params || [])
  for (const [pattern, source] of SERVER_TEXT) {
    const match = text.match(pattern)
    if (match) return i18n.global.t(KEY_BY_TEXT.get(source), match.slice(1))
  }
  return params ? text.replace(/\{(\d+)\}/g, (_, index) => params[index]) : text
}

// English error text is chosen by code (SDD II); the backend's Chinese message is the fallback.
// detail holds the variables the text may need, e.g. retry_after_minutes.
export function errorText(code, message, detail = {}) {
  if (locale.value === 'en' && i18n.global.te('errors.' + code, 'en')) return i18n.global.t('errors.' + code, detail)
  return tr(message)
}

applyLocale(locale.value)
