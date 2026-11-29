import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import ManageAttendance from '../views/ManageAttendance.vue'
import { ApiError } from '../api'

const { mockRequest, mockRoute } = vi.hoisted(() => ({
  mockRequest: vi.fn(),
  mockRoute: { params: { id: '42' }, fullPath: '/manage/events/42/attendance' },
}))

vi.mock('../api', async (importOriginal) => {
  const actual = await importOriginal()
  return {
    ...actual,
    request: (...args) => mockRequest(...args),
  }
})

vi.mock('vue-router', () => ({
  useRoute: () => mockRoute,
}))

const STUBS = {
  RouterLink: {
    props: ['to'],
    template: '<a :href="to"><slot /></a>',
  },
}

// Event ended at 2026-06-10T09:00:00Z (2026-06-10 17:00+08:00).
const EVENT_END_ISO = '2026-06-10T09:00:00Z'

function makeEndedEvent(overrides = {}) {
  return {
    id: 42,
    unit_id: 10,
    unit: { id: 10, name: '資訊工程學系' },
    name: '資工系專題發表會',
    location: '資工系館',
    start_time: '2026-06-10T06:00:00Z',
    end_time: EVENT_END_ISO,
    status: '已結束',
    is_cancelled: false,
    registration_count: 2,
    capacity: 30,
    ...overrides,
  }
}

function makeRoster(overrides = {}) {
  return {
    event_id: 42,
    registration_count: 2,
    checked_in_count: 1,
    check_in_used: true,
    registrations: [
      {
        registration_id: 101,
        name: '陳大文',
        email: 'chen@ntou.edu.tw',
        identity: 'student',
        department: { id: 10, name: '資訊工程學系' },
        grade: 3,
        registered_at: '2026-06-01T02:00:00Z',
        attendance_status: 'present',
        checked_in_at: '2026-06-10T06:05:00Z',
      },
      {
        registration_id: 102,
        name: '林小美',
        email: 'lin@ntou.edu.tw',
        identity: 'student',
        department: { id: 11, name: '電機工程學系' },
        grade: 2,
        registered_at: '2026-06-01T03:00:00Z',
        attendance_status: 'absent',
        checked_in_at: null,
      },
    ],
    waitlist_count: 1,
    waitlist: [
      {
        registration_id: 201,
        name: '候補者不應顯示',
        email: 'wait@ntou.edu.tw',
      },
    ],
    ...overrides,
  }
}

describe('ManageAttendance.vue (ER-US-H01)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    mockRequest.mockReset()
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
  })

  it('allows changing absent to present on day 3 after event end, sends exact PATCH body, and does not offer leave', async () => {
    // Day 3 after end_time: 2026-06-13T09:00:00Z
    vi.setSystemTime(new Date('2026-06-13T09:00:00Z'))

    mockRequest
      .mockResolvedValueOnce(makeEndedEvent())
      .mockResolvedValueOnce(makeRoster())
      .mockResolvedValueOnce({
        event_id: 42,
        registration_count: 2,
        checked_in_count: 2,
        check_in_used: true,
        registration_id: 102,
        attendance_status: 'present',
      })

    const wrapper = mount(ManageAttendance, { global: { stubs: STUBS } })
    await flushPromises()

    // Does not render waitlist or any "請假" option.
    expect(wrapper.text()).not.toContain('候補者不應顯示')
    expect(wrapper.text()).not.toContain('請假')
    expect(wrapper.text()).toContain('出席 1')
    expect(wrapper.text()).toContain('缺席 1')

    // Click "出席" for registration 102 (currently absent).
    const markPresentBtn = wrapper.get('[data-testid="mark-present-102"]')
    expect(markPresentBtn.attributes('disabled')).toBeUndefined()
    await markPresentBtn.trigger('click')
    await flushPromises()

    expect(mockRequest).toHaveBeenNthCalledWith(3, '/events/42/registrations/102/attendance', {
      method: 'PATCH',
      body: { status: 'present' },
    })
    expect(wrapper.text()).toContain('出席 2')
    expect(wrapper.text()).toContain('缺席 0')
    expect(wrapper.findAll('tbody tr')[1].find('.badge.badge-ok').text()).toBe('出席')
  })

  it('switches to read-only on day 8 after event end and at exact 7-day boundary', async () => {
    // 1. Day 8 after end_time: 2026-06-18T09:00:00Z
    vi.setSystemTime(new Date('2026-06-18T09:00:00Z'))
    mockRequest
      .mockResolvedValueOnce(makeEndedEvent())
      .mockResolvedValueOnce(makeRoster())

    const day8Wrapper = mount(ManageAttendance, { global: { stubs: STUBS } })
    await flushPromises()

    expect(day8Wrapper.text()).toContain('已超過活動結束後 7 天修正期限，目前為唯讀狀態，無法修改。')
    expect(day8Wrapper.find('[data-testid="mark-present-102"]').exists()).toBe(false)
    expect(day8Wrapper.find('[data-testid="mark-absent-101"]').exists()).toBe(false)
    expect(day8Wrapper.findAll('tbody button')).toHaveLength(0)

    // 2. Exact 7x24h boundary: 2026-06-17T09:00:00Z (backend rule: now < ends_at + 7 days)
    mockRequest.mockReset()
    vi.setSystemTime(new Date('2026-06-17T09:00:00Z'))
    mockRequest
      .mockResolvedValueOnce(makeEndedEvent())
      .mockResolvedValueOnce(makeRoster())

    const boundaryWrapper = mount(ManageAttendance, { global: { stubs: STUBS } })
    await flushPromises()

    expect(boundaryWrapper.text()).toContain('已超過活動結束後 7 天修正期限，目前為唯讀狀態，無法修改。')
    expect(boundaryWrapper.findAll('tbody button')).toHaveLength(0)
  })

  it('locks page to read-only and shows error when backend returns 409 ATTENDANCE_CORRECTION_CLOSED', async () => {
    // Client clock still thinks it is day 6, but server rejects with 409.
    vi.setSystemTime(new Date('2026-06-16T09:00:00Z'))
    const closedError = new ApiError(
      409,
      'ATTENDANCE_CORRECTION_CLOSED',
      '僅可於活動結束後 7 天內修正',
      {},
      { code: 'ATTENDANCE_CORRECTION_CLOSED', message: '僅可於活動結束後 7 天內修正' },
    )

    mockRequest
      .mockResolvedValueOnce(makeEndedEvent())
      .mockResolvedValueOnce(makeRoster())
      .mockRejectedValueOnce(closedError)

    const wrapper = mount(ManageAttendance, { global: { stubs: STUBS } })
    await flushPromises()

    await wrapper.get('[data-testid="mark-present-102"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('.alert-error').text()).toContain('僅可於活動結束後 7 天內修正')
    expect(wrapper.text()).toContain('目前不在可修正出席的時間範圍內（僅限活動結束後 7 天內），已切換為唯讀狀態。')
    expect(wrapper.findAll('tbody button')).toHaveLength(0)
  })

  it('keeps page read-only before event ends and enables editing at exact ends_at start boundary', async () => {
    // 1. Before ends_at: 2026-06-10T08:59:59Z
    vi.setSystemTime(new Date('2026-06-10T08:59:59Z'))
    mockRequest
      .mockResolvedValueOnce(makeEndedEvent({ status: '進行中' }))
      .mockResolvedValueOnce(makeRoster())

    const beforeWrapper = mount(ManageAttendance, { global: { stubs: STUBS } })
    await flushPromises()

    expect(beforeWrapper.text()).toContain('活動尚未結束，請於活動結束後 7 天內再進行出席狀態修正。')
    expect(beforeWrapper.findAll('tbody button')).toHaveLength(0)
    beforeWrapper.unmount()

    // 2. Exact ends_at boundary: 2026-06-10T09:00:00Z (backend rule: ends_at <= now < ends_at + 7d)
    mockRequest.mockReset()
    vi.setSystemTime(new Date(EVENT_END_ISO))
    mockRequest
      .mockResolvedValueOnce(makeEndedEvent())
      .mockResolvedValueOnce(makeRoster())

    const atStartWrapper = mount(ManageAttendance, { global: { stubs: STUBS } })
    await flushPromises()

    expect(atStartWrapper.find('[data-testid="mark-present-102"]').exists()).toBe(true)
    expect(atStartWrapper.get('[data-testid="mark-present-102"]').attributes('disabled')).toBeUndefined()
    atStartWrapper.unmount()
  })

  it('shows clear permission error on 403 UNIT_FORBIDDEN for initial load and locks read-only on PATCH 403', async () => {
    vi.setSystemTime(new Date('2026-06-13T09:00:00Z'))
    const forbiddenError = new ApiError(
      403,
      'UNIT_FORBIDDEN',
      '無此單位管理權限',
      {},
      { code: 'UNIT_FORBIDDEN', message: '無此單位管理權限' },
    )

    mockRequest
      .mockResolvedValueOnce(makeEndedEvent())
      .mockRejectedValueOnce(forbiddenError)

    const loadBlocked = mount(ManageAttendance, { global: { stubs: STUBS } })
    await flushPromises()

    expect(loadBlocked.find('.alert-error').text()).toContain('你不是這個活動所屬單位的管理者，無法查看或修正出席名單。')
    loadBlocked.unmount()

    // Also verify 403 during PATCH locks page to read-only.
    mockRequest.mockReset()
    mockRequest
      .mockResolvedValueOnce(makeEndedEvent())
      .mockResolvedValueOnce(makeRoster())
      .mockRejectedValueOnce(forbiddenError)

    const patchBlocked = mount(ManageAttendance, { global: { stubs: STUBS } })
    await flushPromises()

    await patchBlocked.get('[data-testid="mark-present-102"]').trigger('click')
    await flushPromises()

    expect(patchBlocked.text()).toContain('你不是這個活動所屬單位的管理者，已切換為唯讀狀態，無法修改。')
    expect(patchBlocked.findAll('tbody button')).toHaveLength(0)
    patchBlocked.unmount()
  })
})
