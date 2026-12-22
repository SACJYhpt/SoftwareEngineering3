// R4 pages wired to the real backend contract: map coordinates, idle logout, language and documents.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api'
import { auth, login } from '../auth'
import { emptyEventForm, eventFormToPayload, eventToForm, validateEventForm } from '../eventForm'
import { formatEligibilityDescription } from '../format'
import { applyLocale, locale, tr } from '../i18n'
import en from '../i18n/en.json'
import zh from '../i18n/zh-TW.json'
import AdminDocuments from '../components/admin/AdminDocuments.vue'
import EventMap from '../components/EventMap.vue'
import GradeConfirmDialog from '../components/GradeConfirmDialog.vue'
import IdleLogoutDialog from '../components/IdleLogoutDialog.vue'
import LanguageSwitch from '../components/LanguageSwitch.vue'
import MapPicker from '../components/MapPicker.vue'
import DeleteAccount from '../views/DeleteAccount.vue'
import Faq from '../views/Faq.vue'
import Register from '../views/Register.vue'

const { mockReplace } = vi.hoisted(() => ({ mockReplace: vi.fn() }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ path: '/', fullPath: '/', params: {}, query: {} }),
  useRouter: () => ({ push: vi.fn(), replace: mockReplace, currentRoute: { value: { fullPath: '/me/events' } } }),
}))

const fetchMock = vi.fn()
const reply = (status, body) => ({ ok: status < 400, status, headers: new Headers(), json: async () => body })

// handlers: { 'METHOD /path': body | (body) => response }
function serve(handlers) {
  fetchMock.mockImplementation(async (url, { method, body }) => {
    const key = `${method} ${url.replace('/api', '')}`
    if (!(key in handlers)) throw new Error('unexpected request ' + key)
    const handler = handlers[key]
    return typeof handler === 'function' ? handler(body && JSON.parse(body)) : reply(200, handler)
  })
}
const calls = (method, path) => fetchMock.mock.calls.filter(([url, options]) => url === '/api' + path && options.method === method)

beforeEach(() => {
  fetchMock.mockReset()
  mockReplace.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  sessionStorage.clear()
  localStorage.clear()
  auth.token = 'old-token'
  auth.user = { id: 7, name: '王小明', role: 'member', identity: 'student', grade: 2, managed_units: [], locale: 'zh-TW' }
  auth.idleTimeout = 1800
  auth.idleWarning = 60
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('ER-US-B12 map position', () => {
  const event = { unit_id: 1, name: 'A', location: '海大', latitude: 25.1503, longitude: 121.7753 }

  it('sends both coordinates when creating and only when changed when editing', () => {
    const form = { ...emptyEventForm(1), latitude: '25.150300', longitude: '121.775300' }
    expect(eventFormToPayload(form)).toMatchObject({ latitude: 25.1503, longitude: 121.7753 })
    expect(eventFormToPayload(emptyEventForm(1))).not.toHaveProperty('latitude') // optional

    const original = eventToForm(event)
    const edited = { ...original, longitude: '121.780000' }
    expect(eventFormToPayload(original, original)).toEqual({})
    expect(eventFormToPayload(edited, original)).toEqual({ latitude: 25.1503, longitude: 121.78 })
    expect(eventFormToPayload({ ...original, latitude: '', longitude: '' }, original)).toEqual({ latitude: null, longitude: null })
  })

  it('rejects half-filled or out-of-range coordinates', () => {
    for (const [latitude, longitude] of [['25', ''], ['95', '121'], ['abc', '121']]) {
      const errors = {}
      validateEventForm({ ...emptyEventForm(1), latitude, longitude }, errors)
      expect(errors.latitude).toContain('緯度')
    }
  })

  it('lets the organizer enter and clear coordinates without a map key', async () => {
    const form = emptyEventForm(1)
    const wrapper = mount(MapPicker, { props: { form } })
    expect(wrapper.find('[data-testid="map-canvas"]').exists()).toBe(false)
    await wrapper.find('[data-testid="latitude"]').setValue('25.15')
    expect(form.latitude).toBe('25.15')
  })

  it('links to the coordinates, or to the location text when none are set', () => {
    expect(mount(EventMap, { props: { event } }).find('a').attributes('href')).toContain('25.1503%2C121.7753')
    const textOnly = mount(EventMap, { props: { event: { location: '海大', latitude: null, longitude: null } } })
    expect(textOnly.find('a').attributes('href')).toContain(encodeURIComponent('海大'))
  })
})

describe('ER-US-A06 idle logout', () => {
  it('takes the idle limit from the login response', async () => {
    serve({ 'POST /auth/login': { access_token: 't', idle_timeout_seconds: 900, idle_warning_seconds: 30, user: { id: 7, locale: 'zh-TW' } } })
    await login('a@ntou.edu.tw', 'x')
    expect(auth).toMatchObject({ token: 't', idleTimeout: 900, idleWarning: 30 })
  })

  it('warns one minute before the limit and continues the session on request', async () => {
    vi.useFakeTimers()
    serve({ 'POST /auth/keepalive': { access_token: 'new-token', idle_timeout_seconds: 1800, idle_warning_seconds: 60 } })
    const wrapper = mount(IdleLogoutDialog)
    await vi.advanceTimersByTimeAsync(1735 * 1000)
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(10 * 1000)
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(true)

    fetchMock.mockClear()
    await wrapper.find('button').trigger('click')
    await vi.advanceTimersByTimeAsync(0)
    expect(calls('POST', '/auth/keepalive')).toHaveLength(1)
    expect(auth.token).toBe('new-token')
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('revokes the token and returns to login when the limit passes, even with background requests', async () => {
    vi.useFakeTimers()
    serve({ 'POST /auth/logout': () => reply(204), 'POST /auth/keepalive': () => reply(204) })
    const wrapper = mount(IdleLogoutDialog)
    await vi.advanceTimersByTimeAsync(1801 * 1000)
    expect(calls('POST', '/auth/logout')).toHaveLength(1)
    expect(auth.token).toBeNull()
    expect(mockReplace).toHaveBeenCalledWith({ path: '/login', query: { idle: '1', redirect: '/me/events' } })
    wrapper.unmount()
  })
})

describe('ER-US-A11 grade confirmation', () => {
  it('shows the prompt only when the server asks, then hides it', async () => {
    const wrapper = mount(GradeConfirmDialog)
    expect(wrapper.find('form').exists()).toBe(false)
    auth.user.grade_confirmation_required = true
    await flushPromises()
    serve({
      'POST /me/grade-confirmation': {},
      'GET /auth/me': { ...auth.user, grade: 3, grade_confirmation_required: false },
    })
    await wrapper.find('select').setValue(3)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(JSON.parse(calls('POST', '/me/grade-confirmation')[0][1].body)).toEqual({ grade: 3 })
    expect(wrapper.find('form').exists()).toBe(false)
  })
})

describe('ER-US-B16 English interface', () => {
  it('saves the language to the account by default', async () => {
    serve({ 'PATCH /me/preferences': {} })
    const wrapper = mount(LanguageSwitch)
    await wrapper.find('select').setValue('en')
    await flushPromises()
    expect(JSON.parse(calls('PATCH', '/me/preferences')[0][1].body)).toEqual({ locale: 'en' })
    expect(auth.user.locale).toBe('en')
    expect(wrapper.find('[role="status"]').exists()).toBe(false)
  })

  it('shows the English FAQ without a notice, and the Chinese one with a notice when untranslated', async () => {
    applyLocale('en')
    const doc = { version: 2, published_at: '2026-12-01T00:00:00Z' }
    serve({ 'GET /faq?locale=en': { ...doc, content: 'English FAQ' } })
    const translated = mount(Faq)
    await flushPromises()
    expect(translated.text()).toContain('English FAQ')
    expect(translated.find('.alert').exists()).toBe(false)

    serve({
      'GET /faq?locale=en': () => reply(503, { detail: { code: 'DOCUMENT_TRANSLATION_MISSING', message: 'x' } }),
      'GET /faq?locale=zh-TW': { ...doc, content: '中文常見問題' },
    })
    const untranslated = mount(Faq)
    await flushPromises()
    expect(untranslated.text()).toContain('中文常見問題')
    expect(untranslated.find('.alert').exists()).toBe(true)
  })

  it('shows the English privacy notice without a warning and registers the language it was read in', async () => {
    applyLocale('en')
    const doc = { version: 2, published_at: '2026-12-01T00:00:00Z' }
    const fill = async (wrapper) => {
      const values = { '#email': 'new@mail.ntou.edu.tw', '#name': 'New', '#identity': 'student' }
      for (const [field, value] of Object.entries(values)) await wrapper.find(field).setValue(value)
      await flushPromises()
      const rest = { '#department': 1, '#grade': 1, '#password': 'NewPassword123', '#confirm': 'NewPassword123' }
      for (const [field, value] of Object.entries(rest)) await wrapper.find(field).setValue(value)
      await wrapper.find('.consent input').setValue(true)
      await wrapper.find('form').trigger('submit')
      await flushPromises()
    }
    const common = { 'GET /units?kind=department': [{ id: 1, name: '資訊工程學系' }], 'POST /auth/register': {} }
    serve({ ...common, 'GET /privacy-notice?locale=en': { ...doc, content: 'English notice' } })
    const translated = mount(Register, { global: { stubs: { RouterLink: true } } })
    await flushPromises()
    expect(translated.text()).toContain('English notice')
    expect(translated.find('.alert-info').exists()).toBe(false)
    await fill(translated)
    expect(JSON.parse(calls('POST', '/auth/register')[0][1].body)).toMatchObject({ locale: 'en', privacy_version: 2 })

    fetchMock.mockClear()
    serve({
      ...common,
      'GET /privacy-notice?locale=en': () => reply(503, { detail: { code: 'DOCUMENT_TRANSLATION_MISSING', message: 'x' } }),
      'GET /privacy-notice?locale=zh-TW': { ...doc, content: '中文告知' },
    })
    const untranslated = mount(Register, { global: { stubs: { RouterLink: true } } })
    await flushPromises()
    expect(untranslated.text()).toContain('中文告知')
    expect(untranslated.find('.alert-info').exists()).toBe(true)
    await fill(untranslated)
    expect(JSON.parse(calls('POST', '/auth/register')[0][1].body)).toMatchObject({ locale: 'zh-TW' })
  })

  it('lets an administrator load and publish both languages', async () => {
    const doc = { version: 1, published_at: '2026-12-01T00:00:00Z' }
    serve({
      'GET /privacy-notice?locale=zh-TW': { ...doc, content: '舊' },
      'GET /privacy-notice?locale=en': { ...doc, content: 'old' },
      'POST /admin/documents/privacy': { version: 2 },
    })
    vi.stubGlobal('confirm', () => true)
    const wrapper = mount(AdminDocuments)
    await flushPromises()
    expect(wrapper.find('#english').element.value).toBe('old')
    const publish = wrapper.find('button.btn')
    expect(publish.attributes('disabled')).toBeDefined() // nothing changed yet
    await wrapper.find('#content').setValue('新')
    await wrapper.find('#english').setValue('new')
    await publish.trigger('click')
    await flushPromises()
    expect(JSON.parse(calls('POST', '/admin/documents/privacy')[0][1].body)).toEqual({ content: '新', content_en: 'new' })
  })

  it('asks for a word that can be typed on an English keyboard before deleting an account', async () => {
    applyLocale('en')
    const wrapper = mount(DeleteAccount)
    const [password, word] = wrapper.findAll('input')
    await password.setValue('abc12345')
    await word.setValue('DELETE')
    expect(wrapper.find('button').attributes('disabled')).toBeUndefined()
  })

  it('translates error codes with their variables, server labels and eligibility text', () => {
    applyLocale('en')
    expect(new ApiError(429, 'LOGIN_LOCKED', '登入失敗', {}, { retry_after_minutes: 8 }).message).toContain('8 minutes')
    expect(tr('候補第 3 位')).toBe('Waitlist position 3')
    expect(tr('活動名稱不翻譯')).toBe('活動名稱不翻譯')
    expect(formatEligibilityDescription({ eligibility_identities: ['student'], eligibility_grades: [5] }))
      .toBe('Identity: Student; Year of study: Graduate year 1')
    expect(locale.value).toBe('en')
  })

  it('has no untranslated text left in any page', () => {
    const CJK = /[\u4e00-\u9fff]/
    const root = join(process.cwd(), 'src')
    const files = readdirSync(root, { recursive: true }).map(String)
      .filter((name) => /\.(vue|js)$/.test(name) && !name.includes('__tests__'))
    const known = new Set(Object.values(zh))
    const problems = []
    for (const name of files) {
      const source = readFileSync(join(root, name), 'utf8')
      for (const [, text] of source.matchAll(/\btr\('([^']*)'/g)) {
        if (CJK.test(text) && !known.has(text)) problems.push(`${name}: no translation for ${text}`)
      }
      if (!name.endsWith('.vue') || name.endsWith('LanguageSwitch.vue')) continue
      const template = source.slice(source.indexOf('<template>'), source.lastIndexOf('</template>'))
        .replace(/<!--[\s\S]*?-->/g, '')
        .replace(/\{\{[\s\S]*?\}\}/g, '') // expressions are covered by the tr() check
        .replace(/\s[:@#]?[\w.:-]+="[^"]*"/g, (attribute) => (/^\s[:@#v]/.test(attribute) ? '' : attribute))
      const left = template.match(/[^\n]*[\u4e00-\u9fff][^\n]*/)
      if (left) problems.push(`${name}: ${left[0].trim()}`)
    }
    expect(problems).toEqual([])
    expect(Object.keys(en).sort()).toEqual(Object.keys(zh).sort())
    expect(Object.entries(en).filter(([, text]) => typeof text === 'string' && CJK.test(text))).toEqual([])
  })
})
