import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import EventDetail from '../views/EventDetail.vue'
import MyEvents from '../views/MyEvents.vue'
import Roster from '../views/Roster.vue'
import CancellationRequest from '../views/CancellationRequest.vue'
import { ApiError } from '../api'
import { auth } from '../auth'
import { formatDateTime } from '../format'

const { mockRequest, mockRoute, mockRouterPush, mockRouterReplace } = vi.hoisted(() => ({
  mockRequest: vi.fn(),
  mockRoute: { params: { id: '42' }, fullPath: '/events/42' },
  mockRouterPush: vi.fn(),
  mockRouterReplace: vi.fn(),
}))

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal()
  return { ...actual, request: (...args) => mockRequest(...args), download: vi.fn() }
})

vi.mock('vue-router', () => ({
  useRoute: () => mockRoute,
  useRouter: () => ({ push: mockRouterPush, replace: mockRouterReplace }),
}))

const STUBS = {
  RouterLink: {
    props: ['to'],
    template: '<a :href="typeof to === \'string\' ? to : to.path"><slot /></a>',
  },
}

function makeEvent(overrides = {}) {
  return {
    id: 42, unit_id: 10, unit: { id: 10, name: '資訊工程學系' },
    name: '企業參訪', type: '參訪', description: '活動描述', location: '資工系館',
    contact_information: 'cs@ntou.edu.tw',
    start_time: '2030-05-10T07:00:00Z', end_time: '2030-05-10T09:00:00Z',
    registration_start: '2030-05-01T01:00:00Z', registration_deadline: '2030-05-09T10:00:00Z',
    capacity: 40, registration_count: 5, status: '開放中', my_registration_status: '未報名',
    can_register: true, notes: null, waitlist_enabled: false, waitlist_capacity: null, waitlist_count: 0,
    eligibility_identities: [], eligibility_department_ids: [], eligibility_grades: [],
    eligibility_description: '不限', can_cancel_registration: false, can_request_cancellation: false,
    direct_cancel_deadline: null, cancellation_request: null,
    ...overrides,
  }
}

function routeTo(handlers) {
  mockRequest.mockImplementation(async (path, options = {}) => {
    const key = `${options.method || 'GET'} ${path}`
    const handler = handlers[key]
    if (handler === undefined) throw new Error(`unexpected request ${key}`)
    return typeof handler === 'function' ? handler(options) : handler
  })
}

function calls(method, path) {
  return mockRequest.mock.calls.filter(([p, o = {}]) => p === path && (o.method || 'GET') === method)
}

const mountWith = (component) => mount(component, { global: { stubs: STUBS } })

beforeEach(() => {
  mockRequest.mockReset()
  mockRouterPush.mockReset()
  mockRouterReplace.mockReset()
  mockRoute.params.id = '42'
  mockRoute.fullPath = '/events/42'
  sessionStorage.clear()
  auth.token = 'test-token'
  auth.user = {
    id: 1, name: '王小明', email: 'student@mail.ntou.edu.tw', role: 'member', identity: 'student',
    department: { id: 10, name: '資訊工程學系' }, grade: 3, managed_units: [],
  }
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('EventDetail.vue waitlist button states and messages (ER-US-D05)', () => {
  it('shows green 立即報名 when seats remain', async () => {
    routeTo({ 'GET /events/42': makeEvent() })
    const wrapper = mountWith(EventDetail)
    await flushPromises()
    const button = wrapper.get('.action button.btn-large')
    expect(button.text()).toBe('立即報名')
    expect(button.classes()).toContain('btn-register')
    expect(button.attributes('disabled')).toBeUndefined()
  })

  it('shows orange 加入候補 when full with waitlist room and displays the rank message', async () => {
    let joined = false
    routeTo({
      'GET /events/42': () => joined
        ? makeEvent({ status: '已額滿', waitlist_enabled: true, waitlist_capacity: 5, waitlist_count: 3,
          my_registration_status: '候補第 3 位', waitlist_position: 3, can_register: false })
        : makeEvent({ status: '已額滿', waitlist_enabled: true, waitlist_capacity: 5, waitlist_count: 2 }),
      'POST /events/42/registrations': () => { joined = true; return { status: 'waitlisted', waitlist_position: 3, message: '已加入候補，目前第 3 位' } },
    })
    const wrapper = mountWith(EventDetail)
    await flushPromises()
    const button = wrapper.get('.action button.btn-large')
    expect(button.text()).toBe('加入候補')
    expect(button.classes()).toContain('btn-waitlist')
    await button.trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('已加入候補，目前第 3 位')
    expect(wrapper.get('.alert-waitlist').text()).toContain('候補第 3 位')
  })

  it('shows disabled 名額已滿 when the event is full without waitlist', async () => {
    routeTo({ 'GET /events/42': makeEvent({ status: '已額滿', registration_count: 40 }) })
    const wrapper = mountWith(EventDetail)
    await flushPromises()
    const button = wrapper.get('.action button.btn-large')
    expect(button.text()).toBe('名額已滿')
    expect(button.attributes('disabled')).toBeDefined()
  })

  it('shows the server message when both seats and waitlist fill at submit time', async () => {
    routeTo({
      'GET /events/42': makeEvent({ status: '已額滿', waitlist_enabled: true, waitlist_capacity: 5, waitlist_count: 4 }),
      'POST /events/42/registrations': () => { throw new ApiError(409, 'WAITLIST_FULL', '名額與候補皆已額滿', {}, { code: 'WAITLIST_FULL' }) },
    })
    const wrapper = mountWith(EventDetail)
    await flushPromises()
    await wrapper.get('.action button.btn-large').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('名額與候補皆已額滿')
  })
})

describe('EventDetail.vue cancel waitlist (ER-US-E03)', () => {
  it('requires confirmation, then leaves the waitlist and refreshes status', async () => {
    let cancelled = false
    routeTo({
      'GET /events/42': () => cancelled
        ? makeEvent({ status: '已額滿', my_registration_status: '已取消' })
        : makeEvent({ status: '已額滿', waitlist_enabled: true, waitlist_capacity: 5, waitlist_count: 3,
          my_registration_status: '候補第 2 位', waitlist_position: 2, can_register: false }),
      'DELETE /events/42/registrations/me': () => { cancelled = true; return { message: '已取消報名' } },
    })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    const wrapper = mountWith(EventDetail)
    await flushPromises()
    const waitlistBox = wrapper.get('.alert-waitlist')
    expect(waitlistBox.text()).toContain('候補第 2 位')
    await waitlistBox.get('button').trigger('click')
    await flushPromises()
    expect(calls('DELETE', '/events/42/registrations/me')).toHaveLength(0)
    await wrapper.get('.alert-waitlist button').trigger('click')
    await flushPromises()
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(calls('DELETE', '/events/42/registrations/me')).toHaveLength(1)
    expect(wrapper.text()).toContain('已取消候補。')
    expect(wrapper.find('.alert-waitlist').exists()).toBe(false)
  })
})

describe('EventDetail.vue promotion and not-promoted status (ER-US-E05, E06)', () => {
  it('shows 已報名 after promotion', async () => {
    routeTo({ 'GET /events/42': makeEvent({ status: '已額滿', my_registration_status: '已報名', can_register: false, can_cancel_registration: true }) })
    const wrapper = mountWith(EventDetail)
    await flushPromises()
    expect(wrapper.get('.my-status').text()).toContain('已報名')
    expect(wrapper.find('.alert-waitlist').exists()).toBe(false)
  })

  it('shows 未遞補 and does not offer registration or waitlist cancel', async () => {
    routeTo({ 'GET /events/42': makeEvent({ status: '已截止', my_registration_status: '未遞補', can_register: false }) })
    const wrapper = mountWith(EventDetail)
    await flushPromises()
    expect(wrapper.get('.action .badge-muted').text()).toBe('未遞補')
    const button = wrapper.get('.action button.btn-large')
    expect(button.text()).toBe('未遞補')
    expect(button.attributes('disabled')).toBeDefined()
    expect(wrapper.find('.alert-waitlist').exists()).toBe(false)
  })
})

describe('EventDetail.vue registration button rules (ER-US-D05, E05)', () => {
  it('lets a skipped waiter register again while registration is open', async () => {
    routeTo({ 'GET /events/42': makeEvent({ status: '開放中', my_registration_status: '未遞補', can_register: true }) })
    const wrapper = mountWith(EventDetail)
    await flushPromises()
    const button = wrapper.get('.action button.btn-large')
    expect(button.text()).toBe('立即報名')
    expect(button.attributes('disabled')).toBeUndefined()
  })

  it('says whether only the places or also the waitlist are full', async () => {
    for (const [waitlist_enabled, label] of [[true, '名額與候補皆已額滿'], [false, '名額已滿']]) {
      routeTo({ 'GET /events/42': makeEvent({ status: '已額滿', my_registration_status: '未報名', can_register: false, waitlist_enabled, waitlist_count: 1, waitlist_capacity: 1 }) })
      const wrapper = mountWith(EventDetail)
      await flushPromises()
      const button = wrapper.get('.action button.btn-large')
      expect(button.text()).toBe(label)
      expect(button.attributes('disabled')).toBeDefined()
    }
  })
})

describe('EventDetail.vue waitlist conflict choice (ER-US-E07)', () => {
  const conflict = {
    event_id: 12, name: '程式競賽說明會', start_time: '2030-05-10T06:00:00Z', end_time: '2030-05-10T08:00:00Z',
    status: 'waitlisted', waitlist_position: 2, registration_closed: false, action: 'switch',
  }
  const conflictError = () => new ApiError(409, 'WAITLIST_CONFLICT', '與候補中的活動撞期', {},
    { code: 'WAITLIST_CONFLICT', message: '與候補中的活動撞期', conflicts: [conflict] })

  it('offers exactly two options with the current rank; cancelling sends nothing', async () => {
    routeTo({ 'GET /events/42': makeEvent(), 'POST /events/42/registrations': () => { throw conflictError() } })
    const wrapper = mountWith(EventDetail)
    await flushPromises()
    await wrapper.get('.action button.btn-large').trigger('click')
    await flushPromises()
    const choice = wrapper.get('.waitlist-conflict-choice')
    expect(choice.text()).toContain('程式競賽說明會：目前候補第 2 位')
    const buttons = choice.findAll('.conflict-choice-actions button').map((b) => b.text())
    expect(buttons).toEqual(['放棄原活動候補並改報名', '取消這次報名'])
    await choice.findAll('.conflict-choice-actions button')[1].trigger('click')
    await flushPromises()
    expect(wrapper.find('.conflict-error').exists()).toBe(false)
    expect(calls('POST', '/events/42/registrations/switch')).toHaveLength(0)
  })

  it('switches atomically and keeps the original waitlist when the target fills meanwhile', async () => {
    routeTo({
      'GET /events/42': makeEvent(),
      'POST /events/42/registrations': () => { throw conflictError() },
      'POST /events/42/registrations/switch': () => { throw new ApiError(409, 'EVENT_FULL', '活動已額滿', {}, { code: 'EVENT_FULL' }) },
    })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const wrapper = mountWith(EventDetail)
    await flushPromises()
    await wrapper.get('.action button.btn-large').trigger('click')
    await flushPromises()
    await wrapper.get('.waitlist-conflict-choice .conflict-switch-btn').trigger('click')
    await flushPromises()
    expect(calls('POST', '/events/42/registrations/switch')[0][1].body)
      .toEqual({ source_event_ids: [12], source_status: 'waitlisted', confirmed: true, accept_waitlist: false })
    expect(wrapper.text()).toContain('原活動的報名／候補已保留')
  })
})

describe('EventDetail.vue reminder cancellation link landing (ER-US-E08)', () => {
  function openWithToken() {
    window.history.replaceState(null, '', '/events/42#cancel_token=signed-token')
  }

  it('before the deadline shows a confirmation page and cancels only after explicit confirmation', async () => {
    openWithToken()
    routeTo({
      'GET /events/42': makeEvent({ my_registration_status: '已報名', can_register: false, can_cancel_registration: true }),
      'POST /me/cancellation-action': { event_id: 42, registration_id: 7, action: 'cancel', confirmation_required: true,
        method: 'DELETE', path: '/events/42/registrations/me', message: '請確認後取消' },
      'DELETE /events/42/registrations/me': { message: '已取消報名' },
    })
    const wrapper = mountWith(EventDetail)
    await flushPromises()
    expect(window.location.hash).toBe('')
    expect(calls('POST', '/me/cancellation-action')[0][1].body).toEqual({ token: 'signed-token' })
    expect(wrapper.get('.cancel-landing h1').text()).toBe('取消報名確認')
    expect(calls('DELETE', '/events/42/registrations/me')).toHaveLength(0)
    await wrapper.get('.cancel-landing .btn-danger').trigger('click')
    await flushPromises()
    expect(calls('DELETE', '/events/42/registrations/me')).toHaveLength(1)
  })

  it('after the deadline routes to the cancellation request page without changing the registration', async () => {
    openWithToken()
    routeTo({
      'GET /events/42': makeEvent({ my_registration_status: '已報名', can_register: false, can_request_cancellation: true }),
      'POST /me/cancellation-action': { event_id: 42, registration_id: 7, action: 'request_cancellation', confirmation_required: true,
        method: 'POST', path: '/events/42/cancellation-requests', message: '審核期間仍保有報名義務，其他活動可能額滿' },
    })
    mountWith(EventDetail)
    await flushPromises()
    expect(mockRouterReplace).toHaveBeenCalledWith('/events/42/cancellation-request?fromNotification=1')
    expect(calls('POST', '/events/42/cancellation-requests')).toHaveLength(0)
    expect(calls('DELETE', '/events/42/registrations/me')).toHaveLength(0)
  })

  it('sends a logged-out visitor to login and never resolves or uses the token', async () => {
    openWithToken()
    auth.token = null
    auth.user = null
    routeTo({ 'GET /events/42': makeEvent() })
    mountWith(EventDetail)
    await flushPromises()
    expect(mockRouterReplace).toHaveBeenCalledWith({ path: '/login', query: { redirect: '/events/42' } })
    expect(calls('POST', '/me/cancellation-action')).toHaveLength(0)
    expect(calls('DELETE', '/events/42/registrations/me')).toHaveLength(0)
  })

  it('shows a clear message for a link belonging to another account and changes nothing', async () => {
    openWithToken()
    routeTo({
      'GET /events/42': makeEvent({ my_registration_status: '已報名', can_register: false }),
      'POST /me/cancellation-action': () => { throw new ApiError(400, 'CANCELLATION_LINK_INVALID', '取消入口無效、已過期或非本人', {}, {}) },
    })
    const wrapper = mountWith(EventDetail)
    await flushPromises()
    expect(wrapper.text()).toContain('不屬於目前登入的帳號')
    expect(calls('DELETE', '/events/42/registrations/me')).toHaveLength(0)
  })
})

describe('EventDetail.vue cancel options by period (ER-US-E11, F03)', () => {
  it('shows direct cancel with its deadline inside the post-reschedule window', async () => {
    const deadline = '2030-05-09T12:00:00Z'
    routeTo({ 'GET /events/42': makeEvent({ status: '已截止', my_registration_status: '已報名', can_register: false,
      can_cancel_registration: true, direct_cancel_deadline: deadline }) })
    const wrapper = mountWith(EventDetail)
    await flushPromises()
    expect(wrapper.get('.cancel-deadline').text()).toContain(formatDateTime(deadline))
    expect(wrapper.get('button.cancel').text()).toBe('取消報名')
    expect(wrapper.text()).not.toContain('申請取消')
  })

  it('after the window only offers 申請取消', async () => {
    routeTo({ 'GET /events/42': makeEvent({ status: '已截止', my_registration_status: '已報名', can_register: false,
      can_request_cancellation: true }) })
    const wrapper = mountWith(EventDetail)
    await flushPromises()
    expect(wrapper.find('button.cancel').exists()).toBe(false)
    expect(wrapper.get('a.cancel').attributes('href')).toBe('/events/42/cancellation-request')
  })

  it('shows the pending review with the auto-approval time', async () => {
    const autoApprove = '2030-05-10T07:00:00Z'
    routeTo({ 'GET /events/42': makeEvent({ status: '已截止', my_registration_status: '取消申請審核中', can_register: false,
      cancellation_request: { id: 3, status: 'pending', auto_approve_at: autoApprove } }) })
    const wrapper = mountWith(EventDetail)
    await flushPromises()
    expect(wrapper.text()).toContain(`系統將於 ${formatDateTime(autoApprove)} 自動核准`)
  })

  it('hides 申請取消 once the event has started', async () => {
    routeTo({ 'GET /events/42': makeEvent({ status: '進行中', my_registration_status: '已報名', can_register: false }) })
    const wrapper = mountWith(EventDetail)
    await flushPromises()
    expect(wrapper.find('a.cancel').exists()).toBe(false)
    expect(wrapper.text()).toContain('目前無法取消報名或提出取消申請')
  })
})

describe('CancellationRequest.vue availability (ER-US-E11)', () => {
  it('hides the form when the request window is closed', async () => {
    routeTo({ 'GET /events/42': makeEvent({ status: '進行中', my_registration_status: '已報名' }) })
    const wrapper = mountWith(CancellationRequest)
    await flushPromises()
    expect(wrapper.find('form').exists()).toBe(false)
    expect(wrapper.text()).toContain('目前不符合提出取消申請的條件')
  })

  it('shows the server explanation when the event starts before submit', async () => {
    routeTo({
      'GET /events/42': makeEvent({ status: '已截止', my_registration_status: '已報名', can_request_cancellation: true }),
      'POST /events/42/cancellation-requests': () => { throw new ApiError(409, 'CANCELLATION_REQUEST_UNAVAILABLE', '僅可於截止後、活動開始前提出申請', {}, {}) },
    })
    const wrapper = mountWith(CancellationRequest)
    await flushPromises()
    expect(wrapper.text()).toContain('等待核准期間其他活動可能額滿')
    await wrapper.get('textarea').setValue('臨時有事')
    await wrapper.get('input[type="checkbox"]').setValue(true)
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toBe('僅可於截止後、活動開始前提出申請')
    expect(mockRouterReplace).not.toHaveBeenCalled()
  })
})

describe('MyEvents.vue waitlist entries (ER-US-D05, E03, E06)', () => {
  const base = {
    unit: { id: 10, name: '資訊工程學系' }, location: '資工系館', status: '已額滿',
    start_time: '2030-05-10T07:00:00Z', end_time: '2030-05-10T09:00:00Z', registration_deadline: '2030-05-09T10:00:00Z',
  }

  it('lists waitlisted and not-promoted events, and cancels a waitlist after confirmation', async () => {
    let list = [
      { ...base, id: 42, name: '候補活動', my_registration_status: '候補第 1 位', waitlist_position: 1 },
      { ...base, id: 43, name: '未遞補活動', my_registration_status: '未遞補' },
    ]
    routeTo({
      'GET /me/events': () => list,
      'GET /me/events/history': [],
      'DELETE /events/42/registrations/me': () => { list = list.slice(1); return {} },
    })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const wrapper = mountWith(MyEvents)
    await flushPromises()
    const rows = wrapper.findAll('li.row')
    expect(rows[0].text()).toContain('候補第 1 位')
    expect(rows[1].get('.badge-muted').text()).toBe('未遞補')
    expect(rows[1].text()).not.toContain('取消候補')
    await rows[0].get('button').trigger('click')
    await flushPromises()
    expect(calls('DELETE', '/events/42/registrations/me')).toHaveLength(1)
    expect(wrapper.text()).toContain('已取消「候補活動」的候補。')
    expect(wrapper.findAll('li.row')).toHaveLength(1)
  })
})

describe('Roster.vue remove registrant (ER-US-D08)', () => {
  const event = { id: 42, name: '資工系專題講座', status: '開放中', registration_count: 1, capacity: 30 }
  const roster = (withFirst = true) => ({
    event_id: 42, registration_count: withFirst ? 1 : 0, checked_in_count: 0,
    registrations: withFirst ? [{ registration_id: 101, name: '王小明', email: 'ming@ntou.edu.tw', identity: 'student',
      department: { id: 10, name: '資訊工程學系' }, grade: 3, registered_at: '2026-06-01T02:00:00Z' }] : [],
    waitlist: [{ registration_id: 102, name: '陳小華', email: 'hua@ntou.edu.tw', identity: 'student',
      department: { id: 10, name: '資訊工程學系' }, grade: 2, waitlist_position: 1, waitlisted_at: '2026-06-01T03:00:00Z' }],
  })

  it('requires a reason and a second confirmation before removing', async () => {
    let removed = false
    routeTo({
      'GET /events/42': event,
      'GET /events/42/registrations': () => roster(!removed),
      'POST /events/42/registrations/101/remove': () => { removed = true; return { status: 'removed' } },
    })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true)
    const wrapper = mountWith(Roster)
    await flushPromises()
    expect(wrapper.get('.waitlist-section').text()).toContain('陳小華')
    await wrapper.get('tbody tr button.btn-danger').trigger('click')
    const confirmButton = () => wrapper.get('.remove-dialog .dialog-actions .btn-danger')
    expect(confirmButton().attributes('disabled')).toBeDefined()
    await wrapper.get('.remove-dialog textarea').setValue('   ')
    expect(confirmButton().attributes('disabled')).toBeDefined()
    await wrapper.get('.remove-dialog textarea').setValue('資格不符')
    await confirmButton().trigger('click')
    await flushPromises()
    expect(calls('POST', '/events/42/registrations/101/remove')).toHaveLength(0)
    await confirmButton().trigger('click')
    await flushPromises()
    expect(confirm).toHaveBeenCalledTimes(2)
    expect(calls('POST', '/events/42/registrations/101/remove')[0][1].body).toEqual({ reason: '資格不符', confirmed: true })
    expect(wrapper.find('.remove-dialog').exists()).toBe(false)
    expect(wrapper.text()).not.toContain('王小明')
  })

  it('shows the server error when another unit manager tries to remove', async () => {
    routeTo({
      'GET /events/42': event,
      'GET /events/42/registrations': roster(),
      'POST /events/42/registrations/101/remove': () => { throw new ApiError(403, 'UNIT_FORBIDDEN', '你不是此活動所屬單位的管理者', {}, {}) },
    })
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const wrapper = mountWith(Roster)
    await flushPromises()
    await wrapper.get('tbody tr button.btn-danger').trigger('click')
    await wrapper.get('.remove-dialog textarea').setValue('資格不符')
    await wrapper.get('.remove-dialog .dialog-actions .btn-danger').trigger('click')
    await flushPromises()
    expect(wrapper.get('.remove-dialog .alert-error').text()).toBe('你不是此活動所屬單位的管理者')
  })
})
