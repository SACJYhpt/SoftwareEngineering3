import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../api'
import { auth } from '../auth'
import { applyLocale } from '../i18n'
import EventCalendar from '../components/EventCalendar.vue'
import AdminUnitStats from '../components/admin/AdminUnitStats.vue'
import Admin from '../views/Admin.vue'
import ChangePassword from '../views/ChangePassword.vue'
import DeleteAccount from '../views/DeleteAccount.vue'
import EventDetail from '../views/EventDetail.vue'
import Home from '../views/Home.vue'
import UnitEvents from '../views/UnitEvents.vue'

const { mockRequest, mockRoute, mockRouterPush, mockRouterReplace } = vi.hoisted(() => ({
  mockRequest: vi.fn(),
  mockRoute: { path: '/', fullPath: '/', params: {}, query: {} },
  mockRouterPush: vi.fn(),
  mockRouterReplace: vi.fn(),
}))

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    request: (...args) => mockRequest(...args),
    download: vi.fn(),
  }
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

function mountView(component, props = {}) {
  return mount(component, {
    props,
    global: { stubs: STUBS },
  })
}

function sampleCard(overrides = {}) {
  return {
    id: 101,
    name: '海大資工講座',
    type: '講座',
    unit: { id: 10, name: '資訊工程學系' },
    location: '電資大樓',
    start_time: '2030-05-15T06:00:00Z',
    end_time: '2030-05-15T08:00:00Z',
    registration_count: 10,
    capacity: 30,
    status: '開放中',
    my_registration_status: null,
    ...overrides,
  }
}

beforeEach(() => {
  mockRequest.mockReset()
  mockRouterPush.mockReset()
  mockRouterReplace.mockReset()
  mockRoute.path = '/'
  mockRoute.fullPath = '/'
  mockRoute.params = {}
  mockRoute.query = {}
  sessionStorage.clear()
  localStorage.clear()
  auth.token = 'initial-jwt-token'
  auth.user = {
    id: 1,
    name: '王小明',
    email: 'student@mail.ntou.edu.tw',
    role: 'member',
    identity: 'student',
    department: { id: 10, name: '資訊工程學系' },
    grade: 2,
    managed_units: [],
  }
})

describe('Batch 2 — 1. Home.vue open_only & include_past backend query forwarding', () => {
  it('passes open_only=true and include_past=true directly to GET /events without extra client-side page loops', async () => {
    const waitlistedOpenCard = sampleCard({
      id: 102,
      name: '額滿但可候補工作坊',
      status: '已額滿',
      waitlist_enabled: true,
      waitlist_count: 1,
    })
    mockRequest.mockImplementation(async (path) => {
      if (path === '/event-types') return [{ id: 1, name: '講座' }]
      if (path.startsWith('/events?')) {
        return { data: [sampleCard(), waitlistedOpenCard], total: 45 }
      }
      throw new Error(`unexpected ${path}`)
    })

    const wrapper = mountView(Home)
    await flushPromises()

    expect(mockRequest).toHaveBeenCalledWith('/events?limit=30&offset=0', { withTotal: true, guestRetry: true })

    mockRequest.mockClear()
    const checkboxes = wrapper.findAll('.filter-row input[type="checkbox"]')
    // Toggle open_only -> must send single request with open_only=true and keep backend-filtered waitlistable items
    await checkboxes[0].setValue(true)
    await flushPromises()

    const openCalls = mockRequest.mock.calls.map(([p]) => p)
    expect(openCalls).toEqual(['/events?limit=30&offset=0&open_only=true'])
    expect(wrapper.text()).toContain('額滿但可候補工作坊')

    // Toggle include_past -> must send include_past=true and NOT show obsolete "尚未提供已結束活動" banner
    mockRequest.mockClear()
    await checkboxes[1].setValue(true)
    await flushPromises()

    expect(mockRequest.mock.calls.map(([p]) => p)).toEqual([
      '/events?limit=30&offset=0&open_only=true&include_past=true',
    ])
    expect(wrapper.text()).not.toContain('目前後端尚未提供已結束活動列表')
  })
})

describe('Batch 2 — 2. EventCalendar.vue [{ date, count, events }] contract & boolean param filtering', () => {
  it('strips empty boolean query params and renders [{ date, count, events }] buckets without Invalid time value', async () => {
    const now = new Date()
    const yyyy = now.getFullYear()
    const mm = String(now.getMonth() + 1).padStart(2, '0')
    const targetDate = `${yyyy}-${mm}-15`

    mockRequest.mockResolvedValue([
      {
        date: targetDate,
        count: 2,
        events: [
          sampleCard({ id: 201, name: '月曆活動甲' }),
          sampleCard({ id: 202, name: '月曆活動乙' }),
        ],
      },
    ])

    const wrapper = mountView(EventCalendar, {
      filters: { q: '', type: '', open_only: '', include_past: '', date_from: '', date_to: '' },
    })
    await flushPromises()

    // Empty strings and date_from/date_to must not leak as ?open_only= into FastAPI bool params
    expect(mockRequest).toHaveBeenCalledWith(
      `/events/calendar?year=${yyyy}&month=${now.getMonth() + 1}`,
      { guestRetry: true },
    )

    const day15 = wrapper.get('[data-testid="calendar-day-15"]')
    expect(day15.text()).toContain('2')

    await day15.trigger('click')
    expect(wrapper.text()).toContain('月曆活動甲')
    expect(wrapper.text()).toContain('月曆活動乙')

    // Updating filters with open_only='true' forwards open_only=true
    mockRequest.mockClear()
    await wrapper.setProps({
      filters: { q: '資工', type: '講座', open_only: 'true', include_past: '' },
    })
    await flushPromises()
    const [calledPath] = mockRequest.mock.calls[0]
    expect(calledPath).toContain('open_only=true')
    expect(calledPath).toContain('type=%E8%AC%9B%E5%BA%A7')
    expect(calledPath).not.toContain('include_past')
  })
})

describe('Batch 2 — 3. EventDetail.vue event follow PUT / DELETE & is_following field', () => {
  it('reads event.is_following and sends PUT to follow and DELETE to unfollow', async () => {
    mockRoute.params = { id: '42' }
    mockRoute.fullPath = '/events/42'

    mockRequest.mockImplementation(async (path, options = {}) => {
      const method = options.method || 'GET'
      if (method === 'GET' && path === '/events/42') {
        return {
          ...sampleCard({ id: 42, status: '報名未開始' }),
          unit_id: 10,
          description: '說明',
          contact_information: 'cs@ntou.edu.tw',
          registration_start: '2030-05-01T00:00:00Z',
          registration_deadline: '2030-05-10T00:00:00Z',
          can_register: false,
          is_following: false,
        }
      }
      if (method === 'PUT' && path === '/events/42/follow') {
        return { event_id: 42, is_following: true }
      }
      if (method === 'DELETE' && path === '/events/42/follow') {
        return { event_id: 42, is_following: false }
      }
      throw new Error(`unexpected ${method} ${path}`)
    })

    const wrapper = mountView(EventDetail)
    await flushPromises()

    const followBtn = wrapper.get('[data-testid="follow-toggle"]')
    expect(followBtn.text()).toBe('關注')

    await followBtn.trigger('click')
    await flushPromises()
    expect(mockRequest).toHaveBeenCalledWith('/events/42/follow', { method: 'PUT' })
    expect(followBtn.text()).toBe('取消關注')

    await followBtn.trigger('click')
    await flushPromises()
    expect(mockRequest).toHaveBeenCalledWith('/events/42/follow', { method: 'DELETE' })
    expect(followBtn.text()).toBe('關注')
  })
})

describe('Batch 2 — 4. UnitEvents.vue GET /units/:id & GET /events?unit_id=:id&include_past=true', () => {
  it('fetches unit detail via GET /units/:id and unit events via GET /events?unit_id=:id&include_past=true', async () => {
    mockRoute.params = { id: '10' }
    mockRequest.mockImplementation(async (path) => {
      if (path === '/units/10') {
        return { id: 10, name: '資訊工程學系', kind: 'department', is_active: false }
      }
      if (path === '/events?unit_id=10&include_past=true') {
        return { data: [sampleCard({ id: 301, name: '資工系歷年專題展' })], total: 1 }
      }
      throw new Error(`unexpected ${path}`)
    })

    const wrapper = mountView(UnitEvents)
    await flushPromises()

    const calledPaths = mockRequest.mock.calls.map(([p]) => p)
    expect(calledPaths).toContain('/units/10')
    expect(calledPaths).toContain('/events?unit_id=10&include_past=true')
    expect(calledPaths).not.toContain('/units')
    expect(wrapper.get('h1').text()).toBe('資訊工程學系')
    expect(wrapper.text()).toContain('停用')
    expect(wrapper.text()).toContain('資工系歷年專題展')
  })
})

describe('Batch 2 — 5. ChangePassword.vue token rotation on PATCH /me/password', () => {
  it('replaces auth.token and sessionStorage with the new access_token returned by PATCH /me/password', async () => {
    mockRequest.mockResolvedValueOnce({
      access_token: 'new-rotated-jwt-token',
      token_type: 'bearer',
      expires_in: 3600,
    })

    const wrapper = mountView(ChangePassword)
    const inputs = wrapper.findAll('input[type="password"]')
    await inputs[0].setValue('OldPass123')
    await inputs[1].setValue('NewPass456')
    await inputs[2].setValue('NewPass456')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(mockRequest).toHaveBeenCalledWith('/me/password', {
      method: 'PATCH',
      body: { current_password: 'OldPass123', new_password: 'NewPass456' },
    })
    expect(auth.token).toBe('new-rotated-jwt-token')
    expect(JSON.parse(sessionStorage.getItem('ntou-events-session')).token).toBe('new-rotated-jwt-token')
    expect(wrapper.text()).toContain('修改成功，其他裝置已登出')
  })
})

describe('Batch 2 — 6. DeleteAccount.vue POST /me/account-deletion & detail.events blockers', () => {
  it('calls POST /me/account-deletion, renders detail.events blockers on 409, and clears session on success', async () => {
    mockRequest
      .mockRejectedValueOnce(
        new ApiError(
          409,
          'ACCOUNT_HAS_LOCKED_REGISTRATIONS',
          '仍有已截止且尚未結束的報名，請先完成取消申請',
          {},
          {
            code: 'ACCOUNT_HAS_LOCKED_REGISTRATIONS',
            message: '仍有已截止且尚未結束的報名，請先完成取消申請',
            events: [{ id: 88, name: '已截止海洋觀測講座' }],
          },
        ),
      )
      .mockResolvedValueOnce({ message: '帳號已刪除', deleted: true })

    const wrapper = mountView(DeleteAccount)
    await wrapper.get('input[type="password"]').setValue('MyPass123')
    await wrapper.findAll('input')[1].setValue('刪除')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    expect(mockRequest).toHaveBeenCalledWith('/me/account-deletion', {
      method: 'POST',
      body: { password: 'MyPass123', confirm: true },
    })
    expect(wrapper.text()).toContain('已截止海洋觀測講座')
    expect(wrapper.get('.blocker-item a').attributes('href')).toBe('/events/88/cancellation-request')
    expect(auth.token).toBe('initial-jwt-token')

    // Retry when unblocked -> clears session and redirects to /?deleted=1
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(auth.token).toBeNull()
    expect(mockRouterReplace).toHaveBeenCalledWith({ path: '/', query: { deleted: '1' } })
  })
})

describe('Batch 2 — 7. AdminUnitStats.vue & Admin.vue 單位統計 tab', () => {
  const STATS_RESPONSE = {
    items: [
      {
        unit_id: 10,
        unit_name: '資訊工程學系',
        unit_kind: 'department',
        event_count: 5,
        registered_count: 82,
        total_capacity: 120,
        avg_capacity: 24.0,
      },
      {
        unit_id: 20,
        unit_name: '學生事務處',
        unit_kind: 'office',
        event_count: 2,
        registered_count: 45,
        total_capacity: null,
        avg_capacity: null,
      },
      {
        unit_id: 30,
        unit_name: '吉他社',
        unit_kind: 'club',
        event_count: 3,
        registered_count: 19,
        total_capacity: 70,
        avg_capacity: 23.3,
      },
    ],
  }

  it('renders unit stats rows, readable kind labels, null unlimited capacities, and bilingual labels', async () => {
    mockRequest.mockResolvedValueOnce(STATS_RESPONSE)

    const wrapper = mountView(AdminUnitStats)
    await flushPromises()

    expect(mockRequest).toHaveBeenCalledWith('/admin/stats/units')
    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(3)

    expect(rows[0].text()).toContain('資訊工程學系')
    expect(rows[0].text()).toContain('系所')
    expect(rows[0].text()).toContain('5')
    expect(rows[0].text()).toContain('82')
    expect(rows[0].text()).toContain('120')
    expect(rows[0].text()).toContain('24.0')

    // Null capacities render friendly 不限名額 badge
    expect(rows[1].text()).toContain('學生事務處')
    expect(rows[1].text()).toContain('行政單位')
    expect(rows[1].findAll('.badge-muted').map((b) => b.text())).toEqual(['不限名額', '不限名額'])

    expect(rows[2].text()).toContain('吉他社')
    expect(rows[2].text()).toContain('社團')
    expect(rows[2].text()).toContain('23.3')

    // Switch to English -> labels & unlimited badges translate cleanly
    applyLocale('en')
    await flushPromises()
    expect(wrapper.text()).toContain('Active events')
    expect(wrapper.text()).toContain('Department')
    expect(wrapper.text()).toContain('Unlimited')
  })

  it('handles empty state, error state with retry, and integrates into Admin.vue ?tab=stats', async () => {
    mockRequest
      .mockRejectedValueOnce(new Error('統計載入失敗'))
      .mockResolvedValueOnce({ items: [] })

    const wrapper = mountView(AdminUnitStats)
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('統計載入失敗')

    await wrapper.get('.retry-btn').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('目前尚無有效活動的單位統計資料')

    // Mount inside Admin.vue with ?tab=stats
    mockRequest.mockReset()
    mockRoute.query = { tab: 'stats' }
    mockRequest.mockResolvedValueOnce(STATS_RESPONSE)

    const adminWrapper = mountView(Admin)
    await flushPromises()
    const activeTab = adminWrapper.find('[role="tab"].active')
    expect(activeTab.text()).toBe('單位統計')
    expect(mockRequest).toHaveBeenCalledWith('/admin/stats/units')
    expect(adminWrapper.text()).toContain('資訊工程學系')
  })
})
