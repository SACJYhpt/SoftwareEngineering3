// MVP to R3 pages on the real routes: login redirect, account mail links, cancellation review,
// event cancellation and the administrator lists. Only fetch is replaced.
import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { auth } from '../auth'
import router from '../router'
import AdminBackups from '../components/admin/AdminBackups.vue'
import AdminEmails from '../components/admin/AdminEmails.vue'
import AdminEventTypes from '../components/admin/AdminEventTypes.vue'
import AdminUnits from '../components/admin/AdminUnits.vue'
import ForgotPassword from '../views/ForgotPassword.vue'
import Login from '../views/Login.vue'
import ManageCancellationRequests from '../views/ManageCancellationRequests.vue'
import ManageEvents from '../views/ManageEvents.vue'
import ResetPassword from '../views/ResetPassword.vue'
import VerifyEmail from '../views/VerifyEmail.vue'

const fetchMock = vi.fn()
const reply = (status, body) => ({ ok: status < 400, status, headers: new Headers(), json: async () => body })
const fail = (status, code, message = code, extra = {}) => () => reply(status, { detail: { code, message, ...extra } })

// handlers: { 'METHOD /path': body | (body) => response }
function serve(handlers) {
  fetchMock.mockImplementation(async (url, { method, body }) => {
    const key = `${method} ${url.replace('/api', '')}`
    if (!(key in handlers)) throw new Error('unexpected request ' + key)
    const handler = handlers[key]
    return typeof handler === 'function' ? handler(body && JSON.parse(body)) : reply(200, handler)
  })
}
const sent = (method, path) => fetchMock.mock.calls
  .filter(([url, options]) => url === '/api' + path && options.method === method)
  .map(([, options]) => options.body && JSON.parse(options.body))

const USER = { id: 7, name: '王小明', role: 'member', identity: 'student', grade: 2, managed_units: [], locale: 'zh-TW' }
const MANAGER = { ...USER, id: 3, managed_units: [{ id: 1, name: '資訊工程學系' }] }

let wrapper
const show = (component) => { wrapper = mount(component, { global: { plugins: [router] } }); return wrapper }
const button = (text) => wrapper.findAll('button').find((item) => item.text() === text)

function signIn(user) {
  auth.token = 'token'
  auth.user = user
}

beforeEach(async () => {
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
  vi.stubGlobal('scrollTo', vi.fn())
  sessionStorage.clear()
  localStorage.clear()
  auth.token = null
  auth.user = null
  await router.replace('/')
})
afterEach(() => {
  wrapper?.unmount()
  wrapper = undefined
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('Login.vue (FR-01-04, FR-04-01, NFR-05-05)', () => {
  async function submit(password = 'TestingOnly1') {
    await wrapper.find('#email').setValue('a@mail.ntou.edu.tw')
    await wrapper.find('#password').setValue(password)
    await wrapper.find('form').trigger('submit')
    await flushPromises()
  }
  const accepted = { 'POST /auth/login': { access_token: 'new', user: USER }, 'GET /auth/me': USER }

  it('sends a guest to login and back to the page that asked for it', async () => {
    serve(accepted)
    await router.push('/me/events')
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query.redirect).toBe('/me/events')
    show(Login)
    await submit()
    expect(router.currentRoute.value.fullPath).toBe('/me/events')
    expect(auth.token).toBe('new')
  })

  it.each(['https://evil.example', '//evil.example', '/\\evil.example', 'javascript:alert(1)'])(
    'goes home instead of following the outside address %s', async (redirect) => {
      serve(accepted)
      await router.push({ path: '/login', query: { redirect } })
      show(Login)
      const replace = vi.spyOn(router, 'replace')
      await submit()
      expect(replace).toHaveBeenCalledWith('/')
      expect(router.currentRoute.value.fullPath).toBe('/')
      replace.mockRestore()
    })

  it('clears an expired login and asks to log in again, keeping the page', async () => {
    signIn(USER)
    serve({ 'GET /auth/me': fail(401, 'INVALID_TOKEN') })
    await router.push('/me/events')
    expect(router.currentRoute.value.path).toBe('/login')
    expect(router.currentRoute.value.query).toEqual({ redirect: '/me/events', expired: '1' })
    expect(auth.token).toBe(null)
    expect(show(Login).find('.alert-info').exists()).toBe(true)
  })

  it('keeps a member out of manager and administrator pages', async () => {
    signIn(USER)
    serve({ 'GET /auth/me': USER })
    for (const path of ['/manage', '/events/new', '/admin']) {
      await router.push(path)
      expect(router.currentRoute.value.path).toBe('/')
    }
  })

  it('stays on the page after a wrong password, and shows how long a locked account must wait', async () => {
    serve({ 'POST /auth/login': fail(401, 'INVALID_CREDENTIALS', '帳號或密碼錯誤') })
    await router.push('/login')
    show(Login)
    await submit('wrong')
    expect(wrapper.find('[role="alert"]').text()).toContain('帳號或密碼錯誤')
    expect(wrapper.find('#password').element.value).toBe('')
    serve({ 'POST /auth/login': fail(429, 'LOGIN_LOCKED', '登入失敗次數過多，請於 8 分鐘後再試', { retry_after_minutes: 8 }) })
    await submit('wrong')
    expect(wrapper.find('[role="alert"]').text()).toContain('8 分鐘')
    expect(auth.token).toBe(null)
  })

  it('offers a new verification mail only to an unverified account, then waits 60 seconds', async () => {
    serve({ 'POST /auth/login': fail(403, 'EMAIL_NOT_VERIFIED', '請先完成信箱驗證'), 'POST /auth/resend-verification': {} })
    await router.push('/login')
    show(Login)
    expect(button('重新寄送驗證信')).toBeUndefined()
    await submit()
    await button('重新寄送驗證信').trigger('click')
    await flushPromises()
    expect(sent('POST', '/auth/resend-verification')).toEqual([{ email: 'a@mail.ntou.edu.tw' }])
    expect(button('請等待 60 秒').attributes('disabled')).toBeDefined()
  })
})

describe('account mail links (FR-01-02, FR-01-05)', () => {
  it('asks for a reset link and shows the wait time when asked too often', async () => {
    serve({ 'POST /auth/forgot-password': {} })
    show(ForgotPassword)
    await wrapper.find('form').trigger('submit')
    expect(fetchMock).not.toHaveBeenCalled()
    await wrapper.find('#email').setValue('a@mail.ntou.edu.tw')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('.alert-ok').text()).toContain('若此信箱已註冊')
    serve({ 'POST /auth/forgot-password': fail(429, 'EMAIL_RATE_LIMITED', 'x', { retry_after_seconds: 42 }) })
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('.alert-error').text()).toContain('42')
    expect(wrapper.find('.alert-ok').exists()).toBe(false)
  })

  it('resets the password with the token from the link, after checking both fields', async () => {
    window.history.replaceState(null, '', '/reset-password#token=abc')
    serve({ 'POST /auth/reset-password': {} })
    show(ResetPassword)
    expect(window.location.hash).toBe('') // the token does not stay in the address bar
    await wrapper.find('#password').setValue('short')
    await wrapper.find('#confirm').setValue('other')
    await wrapper.find('form').trigger('submit')
    expect(wrapper.findAll('.error')).toHaveLength(2)
    expect(fetchMock).not.toHaveBeenCalled()
    await wrapper.find('#password').setValue('Changed123')
    await wrapper.find('#confirm').setValue('Changed123')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(sent('POST', '/auth/reset-password')).toEqual([{ token: 'abc', password: 'Changed123' }])
    expect(wrapper.find('.alert-ok').exists()).toBe(true)
  })

  it('offers a new link when the reset link is used or expired', async () => {
    window.history.replaceState(null, '', '/reset-password#token=old')
    serve({ 'POST /auth/reset-password': fail(400, 'LINK_INVALID') })
    show(ResetPassword)
    await wrapper.find('#password').setValue('Changed123')
    await wrapper.find('#confirm').setValue('Changed123')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(wrapper.find('[role="alert"]').text()).toContain('連結已失效')
    expect(wrapper.find('a[href="/forgot-password"]').exists()).toBe(true)
    expect(wrapper.find('button').attributes('disabled')).toBeDefined()
  })

  it('verifies the mailbox from the link, or offers to send a new one', async () => {
    window.history.replaceState(null, '', '/verify-email#token=good')
    serve({ 'POST /auth/verify-email': {} })
    show(VerifyEmail)
    await flushPromises()
    expect(sent('POST', '/auth/verify-email')).toEqual([{ token: 'good' }])
    expect(wrapper.find('.alert-ok').exists()).toBe(true)
    wrapper.unmount()

    window.history.replaceState(null, '', '/verify-email#token=old')
    serve({ 'POST /auth/verify-email': fail(400, 'LINK_INVALID') })
    show(VerifyEmail)
    await flushPromises()
    expect(wrapper.find('.alert-error').text()).toContain('連結已失效')
    expect(button('重新寄送驗證信')).toBeDefined()
  })
})

describe('ManageCancellationRequests.vue (FR-04-16)', () => {
  const item = {
    id: 9, registration_id: 21, applicant_name: '示範研究生', reason: '臨時有事', status: 'pending',
    submitted_at: '2026-12-20T02:00:00Z', auto_approve_at: '2026-12-23T02:00:00Z',
  }
  async function open(handlers) {
    signIn(MANAGER)
    serve({ 'GET /auth/me': MANAGER, 'GET /events/5': { id: 5, name: '專題講座' }, ...handlers })
    await router.push('/manage/events/5/cancellation-requests')
    show(ManageCancellationRequests)
    await flushPromises()
  }

  it('lists only pending requests, with the applicant, reason and automatic approval time', async () => {
    await open({ 'GET /events/5/cancellation-requests': [item, { ...item, id: 8, applicant_name: '已處理者', status: 'rejected' }] })
    expect(wrapper.findAll('.request-card')).toHaveLength(1)
    for (const text of ['專題講座', '示範研究生', '臨時有事', '1 件待處理', '自動核准時間']) expect(wrapper.text()).toContain(text)
    expect(wrapper.text()).not.toContain('已處理者')
  })

  it('approves only after confirmation, then reloads the list', async () => {
    let requests = [item]
    await open({
      'GET /events/5/cancellation-requests': () => reply(200, requests),
      'POST /cancellation-requests/9/review': () => { requests = []; return reply(200, { status: 'approved' }) },
    })
    await button('核准').trigger('click')
    await button('返回').trigger('click')
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(sent('POST', '/cancellation-requests/9/review')).toEqual([])
    await button('核准').trigger('click')
    await button('確認核准').trigger('click')
    await flushPromises()
    expect(sent('POST', '/cancellation-requests/9/review')).toEqual([{ decision: 'approve' }])
    expect(wrapper.find('[role="status"]').text()).toContain('已核准')
    expect(wrapper.findAll('.request-card')).toHaveLength(0)
  })

  it('requires a reason to reject', async () => {
    await open({
      'GET /events/5/cancellation-requests': [item],
      'POST /cancellation-requests/9/review': { status: 'rejected' },
    })
    await button('拒絕').trigger('click')
    await wrapper.find('#reject-reason').setValue('   ')
    await button('確認拒絕').trigger('click')
    expect(wrapper.find('[role="alert"]').text()).toContain('請填寫拒絕原因')
    expect(sent('POST', '/cancellation-requests/9/review')).toEqual([])
    await wrapper.find('#reject-reason').setValue(' 名額已確定 ')
    await button('確認拒絕').trigger('click')
    await flushPromises()
    expect(sent('POST', '/cancellation-requests/9/review')).toEqual([{ decision: 'reject', reason: '名額已確定' }])
  })

  it('says so when the request was already approved automatically or handled by someone else', async () => {
    await open({
      'GET /events/5/cancellation-requests': [item],
      'POST /cancellation-requests/9/review': { status: 'auto_approved' },
    })
    await button('核准').trigger('click')
    await button('確認核准').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="status"]').text()).toContain('自動核准')
    wrapper.unmount()

    await open({
      'GET /events/5/cancellation-requests': [item],
      'POST /cancellation-requests/9/review': fail(409, 'CANCELLATION_REQUEST_PROCESSED', '此申請已處理'),
    })
    await button('核准').trigger('click')
    await button('確認核准').trigger('click')
    await flushPromises()
    expect(wrapper.find('[role="dialog"] .alert-error').text()).not.toBe('')
  })

  it('shows no requests to a manager of another unit', async () => {
    await open({ 'GET /events/5/cancellation-requests': fail(403, 'UNIT_FORBIDDEN', '權限不足') })
    expect(wrapper.find('.alert-error').text()).toContain('權限不足')
    expect(wrapper.find('.request-card').exists()).toBe(false)
  })
})

describe('ManageEvents.vue (FR-03-05, FR-03-07)', () => {
  const event = (id, name, status, start) => ({
    id, name, status, unit_id: 1, unit: { id: 1, name: '資訊工程學系' }, start_time: start, registration_count: 0, capacity: 10,
  })
  const events = [
    event(3, '已結束講座', '已結束', '2026-12-01T02:00:00Z'),
    event(2, '較晚的活動', '開放中', '2027-02-01T02:00:00Z'),
    event(1, '較早的活動', '開放中', '2027-01-01T02:00:00Z'),
  ]
  const names = () => wrapper.findAll('tbody tr').map((row) => row.find('a').text())

  it('lists open events by start time and finished ones only on request, without edit buttons', async () => {
    signIn(MANAGER)
    serve({ 'GET /manage/events': events })
    show(ManageEvents)
    await flushPromises()
    expect(names()).toEqual(['較早的活動', '較晚的活動'])
    await wrapper.find('input[type="checkbox"]').setValue(true)
    expect(names()).toEqual(['已結束講座', '較早的活動', '較晚的活動'])
    const finished = wrapper.find('tbody tr')
    expect(finished.find('a[href="/manage/events/3/edit"]').exists()).toBe(false)
    expect(finished.find('a[href="/manage/events/3/attendance"]').exists()).toBe(true)
  })

  it('cancels an event only with a reason and a second confirmation', async () => {
    signIn(MANAGER)
    serve({ 'GET /manage/events': events, 'POST /events/1/cancel': {} })
    const confirm = vi.fn(() => false)
    vi.stubGlobal('confirm', confirm)
    show(ManageEvents)
    await flushPromises()
    const row = wrapper.find('tbody tr')
    await row.findAll('button')[0].trigger('click')
    const form = wrapper.find('form.cancel-panel')
    expect(form.text()).toContain('較早的活動')
    await form.trigger('submit')
    expect(form.find('.error').exists()).toBe(true)
    expect(confirm).not.toHaveBeenCalled()
    await form.find('#reason').setValue(' 颱風 ')
    await form.trigger('submit')
    expect(sent('POST', '/events/1/cancel')).toEqual([]) // declined in the second confirmation
    confirm.mockReturnValue(true)
    await form.trigger('submit')
    await flushPromises()
    expect(sent('POST', '/events/1/cancel')).toEqual([{ reason: '颱風' }])
    expect(wrapper.find('form.cancel-panel').exists()).toBe(false)
  })
})

describe('administrator lists (FR-03-12, FR-03-13, FR-09-02, FR-09-03)', () => {
  it('shows failed mail first and sends it again on request', async () => {
    const mail = {
      id: 4, created_at: '2026-12-20T02:00:00Z', recipient: 'x@test.invalid', subject: '通知', status: 'failed',
      attempts: 4, failures: [{ at: '2026-12-20T02:07:00Z', error: '連線失敗' }],
    }
    serve({ 'GET /admin/emails?page=1&page_size=20&status=failed': [mail], 'POST /admin/emails/4/retry': {} })
    show(AdminEmails)
    await flushPromises()
    expect(wrapper.text()).toContain('連線失敗')
    await button('手動重寄').trigger('click')
    await flushPromises()
    expect(sent('POST', '/admin/emails/4/retry')).toHaveLength(1)
    expect(wrapper.find('[role="status"]').text()).toContain('x@test.invalid')
  })

  it('shows backup results, or a hint when there are none', async () => {
    serve({ 'GET /admin/backups': [
      { id: 1, created_at: '2026-12-20T02:00:00Z', status: 'success', filename: 'a.db', error: null },
      { id: 2, created_at: '2026-12-21T02:00:00Z', status: 'failed', filename: null, error: '磁碟已滿' },
    ] })
    show(AdminBackups)
    await flushPromises()
    expect(wrapper.findAll('tbody .badge').map((badge) => badge.text())).toEqual(['成功', '失敗'])
    expect(wrapper.text()).toContain('磁碟已滿')
    wrapper.unmount()
    serve({ 'GET /admin/backups': [] })
    show(AdminBackups)
    await flushPromises()
    expect(wrapper.find('.alert-info').exists()).toBe(true)
  })

  it('adds, disables and deletes units, and explains why a used unit cannot be deleted', async () => {
    const unit = { id: 2, name: '電機工程學系', kind: 'department', is_active: true }
    vi.stubGlobal('confirm', () => true)
    serve({
      'GET /admin/units': [unit], 'POST /admin/units': {}, 'PUT /admin/units/2': {},
      'DELETE /admin/units/2': fail(409, 'UNIT_IN_USE', '單位已被使用，只能停用'),
    })
    show(AdminUnits)
    await flushPromises()
    await wrapper.find('form input').setValue('新社團')
    await wrapper.find('form select').setValue('club')
    await wrapper.find('form').trigger('submit')
    await flushPromises()
    expect(sent('POST', '/admin/units')).toEqual([{ name: '新社團', kind: 'club', is_active: true }])
    const [, disable, remove] = wrapper.findAll('tbody button')
    await disable.trigger('click')
    await flushPromises()
    expect(sent('PUT', '/admin/units/2')).toEqual([{ name: '電機工程學系', kind: 'department', is_active: false }])
    await remove.trigger('click')
    await flushPromises()
    expect(wrapper.find('.alert-error').exists()).toBe(true)
  })

  it('renames an event type without sending a unit kind', async () => {
    serve({ 'GET /admin/event-types': [{ id: 6, name: '講座', is_active: true }], 'PUT /admin/event-types/6': {} })
    show(AdminEventTypes)
    await flushPromises()
    await wrapper.findAll('tbody button')[0].trigger('click')
    await wrapper.find('tbody input').setValue('專題講座')
    await wrapper.findAll('tbody button')[0].trigger('click')
    await flushPromises()
    expect(sent('PUT', '/admin/event-types/6')).toEqual([{ name: '專題講座', is_active: true }])
  })
})
