// Login state. sessionStorage (not localStorage) so closing the browser on a
// shared computer drops the token; logout also revokes it on the server.
import { computed, reactive } from 'vue'
import { request } from './api'
import { applyLocale, guestLocale } from './i18n'

const KEY = 'ntou-events-session'
// idleTimeout / idleWarning (seconds) come from the server at login (ER-US-A06).
const EMPTY = { token: null, user: null, idleTimeout: 0, idleWarning: 60 }

function load() {
  try {
    return { ...EMPTY, ...JSON.parse(sessionStorage.getItem(KEY)) }
  } catch {
    return { ...EMPTY }
  }
}

export const auth = reactive(load())
if(auth.user?.locale) applyLocale(auth.user.locale)

export function save() {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(auth))
  } catch {
    // Storage may be blocked (private mode); the session then lasts for this page only.
  }
}

export function clearSession(broadcast = true) {
  const id = auth.user?.id
  if (broadcast && id != null) { try { localStorage.setItem("ntou-logout", JSON.stringify({id, at: Date.now()})) } catch {} }
  auth.token = null
  auth.user = null
  applyLocale(guestLocale())
  try {
    sessionStorage.removeItem(KEY)
  } catch {
    // ignore
  }
}

export const isLoggedIn = computed(() => Boolean(auth.token))
export const managedUnits = computed(() => (auth.user && auth.user.managed_units) || [])
export const isAdmin = computed(() => Boolean(auth.user && auth.user.role === 'admin'))

export async function login(email, password) {
  const result = await request('/auth/login', { method: 'POST', body: { email, password }, withAuth: false })
  auth.user = result.user
  applyLocale(auth.user?.locale || guestLocale())
  replaceToken(result)
  return result.user
}

export async function logout() {
  try {
    if (auth.token) await request('/auth/logout', { method: 'POST' })
  } finally {
    clearSession()
  }
}

// Unit grants can change after login (ER-US-I02), so refresh them before manager pages.
export async function refreshUser() {
  if (!auth.token) return null
  auth.user = await request('/auth/me')
  save()
  return auth.user
}

// Stores the token of a TokenResponse: login, password change and keepalive all return one.
export function replaceToken(result) {
  auth.token = result.access_token
  if (result.idle_timeout_seconds) auth.idleTimeout = result.idle_timeout_seconds
  if (result.idle_warning_seconds) auth.idleWarning = result.idle_warning_seconds
  save()
}

if (typeof window !== 'undefined') window.addEventListener('storage', e => {
  if (e.key === 'ntou-logout' && e.newValue) { try { if (auth.user?.id === JSON.parse(e.newValue).id) clearSession(false) } catch {} }
})
