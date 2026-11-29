import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import CheckIn from '../views/CheckIn.vue'
import MyEvents from '../views/MyEvents.vue'
import { ApiError } from '../api'

const { mockRequest, mockRoute } = vi.hoisted(() => ({
  mockRequest: vi.fn(),
  mockRoute: { params: { id: '42' }, fullPath: '/manage/events/42/check-in' },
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

// Fixed "now" in Taiwan time: 2026-06-15 10:00:00+08:00 (02:00:00Z).
const NOW = new Date('2026-06-15T02:00:00Z')

function makeEvent(overrides = {}) {
  return {
    id: 42,
    unit_id: 10,
    unit: { id: 10, name: '資訊工程學系' },
    name: '資工系實務講座',
    location: '資工系館 101',
    start_time: '2026-06-15T06:00:00Z', // 14:00+08:00 (same Taiwan day)
    end_time: '2026-06-15T09:00:00Z', // 17:00+08:00
    status: '已截止',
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
    checked_in_count: 0,
    check_in_used: false,
    registrations: [
      {
        registration_id: 101,
        name: '王小明',
        email: 'ming.cs@ntou.edu.tw',
        identity: 'student',
        department: { id: 10, name: '資訊工程學系' },
        grade: 3,
        registered_at: '2026-06-01T02:00:00Z',
        attendance_status: 'unrecorded',
        checked_in_at: null,
      },
      {
        registration_id: 102,
        name: '王小明',
        email: 'ming.ee@ntou.edu.tw',
        identity: 'student',
        department: { id: 11, name: '電機工程學系' },
        grade: 2,
        registered_at: '2026-06-01T03:00:00Z',
        attendance_status: 'unrecorded',
        checked_in_at: null,
      },
    ],
    waitlist_count: 1,
    waitlist: [
      {
        registration_id: 201,
        name: '候補林小華',
        email: 'waitlist.lin@ntou.edu.tw',
        identity: 'student',
        department: { id: 12, name: '海洋科學系' },
        grade: 1,
        waitlist_position: 1,
        waitlisted_at: '2026-06-02T01:00:00Z',
      },
    ],
    ...overrides,
  }
}

describe('CheckIn.vue (ER-US-G04)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    mockRequest.mockReset()
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('searches by partial name, never auto-selects same-name or single results, ignores waitlist, and checks in only the selected person', async () => {
    const initialRoster = makeRoster()
    const searchRoster = makeRoster()
    const singleRoster = makeRoster({
      registrations: [initialRoster.registrations[0]],
    })

    mockRequest
      .mockResolvedValueOnce(makeEvent())
      .mockResolvedValueOnce(initialRoster)
      .mockResolvedValueOnce(searchRoster)
      .mockResolvedValueOnce({
        event_id: 42,
        registration_count: 2,
        checked_in_count: 1,
        check_in_used: true,
        registration_id: 102,
        attendance_status: 'present',
      })
      .mockResolvedValueOnce(singleRoster)

    const wrapper = mount(CheckIn, { global: { stubs: STUBS } })
    await flushPromises()

    // Waitlist registrant must never be rendered.
    expect(wrapper.text()).not.toContain('候補林小華')
    expect(wrapper.text()).not.toContain('waitlist.lin@ntou.edu.tw')

    // Search by partial name ("王小") via form submit (Enter must only search, never check in).
    await wrapper.get('#checkin-search').setValue('王小')
    await wrapper.get('form.search-panel').trigger('submit')
    await flushPromises()

    expect(mockRequest).toHaveBeenNthCalledWith(3, '/events/42/registrations?q=%E7%8E%8B%E5%B0%8F')

    // Both same-name registrants are rendered with name, department, and email.
    const cards = wrapper.findAll('.registrant-card')
    expect(cards).toHaveLength(2)
    expect(wrapper.text()).toContain('資訊工程學系')
    expect(wrapper.text()).toContain('ming.cs@ntou.edu.tw')
    expect(wrapper.text()).toContain('電機工程學系')
    expect(wrapper.text()).toContain('ming.ee@ntou.edu.tw')

    // Neither is auto-selected, and confirm button is disabled.
    const radios = wrapper.findAll('input[type="radio"]')
    expect(radios.every((r) => r.element.checked === false)).toBe(true)
    const confirmBtn = wrapper.get('[data-testid="confirm-check-in"]')
    expect(confirmBtn.attributes('disabled')).toBeDefined()

    // Explicitly select the second 王小明 (registration_id: 102) and confirm check-in.
    await radios[1].setValue(true)
    expect(confirmBtn.attributes('disabled')).toBeUndefined()
    await confirmBtn.trigger('click')
    await flushPromises()

    expect(mockRequest).toHaveBeenNthCalledWith(4, '/events/42/registrations/102/check-in', {
      method: 'POST',
    })
    expect(wrapper.text()).toContain('已報到 1 ／ 正式 2')
    expect(cards[0].text()).toContain('未報到')
    expect(cards[1].text()).toContain('已報到')

    // Selecting an already checked-in person keeps the confirm button disabled.
    await wrapper.findAll('input[type="radio"]')[1].setValue(true)
    expect(wrapper.get('[data-testid="confirm-check-in"]').attributes('disabled')).toBeDefined()

    // Even a single search result must NOT be auto-selected.
    await wrapper.get('#checkin-search').setValue('ming.cs')
    await wrapper.get('form.search-panel').trigger('submit')
    await flushPromises()

    expect(mockRequest).toHaveBeenNthCalledWith(5, '/events/42/registrations?q=ming.cs')
    const singleRadios = wrapper.findAll('input[type="radio"]')
    expect(singleRadios).toHaveLength(1)
    expect(singleRadios[0].element.checked).toBe(false)
    expect(wrapper.get('[data-testid="confirm-check-in"]').attributes('disabled')).toBeDefined()
  })

  it('uses API checked_in_count so idempotent repeat check-in never double-counts', async () => {
    // Simulate another manager already checked in 101 in backend (checked_in_count stays 1).
    mockRequest
      .mockResolvedValueOnce(makeEvent())
      .mockResolvedValueOnce(makeRoster({ checked_in_count: 1 }))
      .mockResolvedValueOnce({
        event_id: 42,
        registration_count: 2,
        checked_in_count: 1,
        check_in_used: true,
        registration_id: 101,
        attendance_status: 'present',
      })

    const wrapper = mount(CheckIn, { global: { stubs: STUBS } })
    await flushPromises()

    expect(wrapper.text()).toContain('已報到 1 ／ 正式 2')

    await wrapper.findAll('input[type="radio"]')[0].setValue(true)
    await wrapper.get('[data-testid="confirm-check-in"]').trigger('click')
    await flushPromises()

    // Must remain 1 / 2, not increment to 2 / 2.
    expect(wrapper.text()).toContain('已報到 1 ／ 正式 2')
  })

  it('shows clear permission error on 403 UNIT_FORBIDDEN during initial load and check-in', async () => {
    const forbiddenError = new ApiError(
      403,
      'UNIT_FORBIDDEN',
      '無此單位管理權限',
      {},
      { code: 'UNIT_FORBIDDEN', message: '無此單位管理權限' },
    )

    mockRequest
      .mockResolvedValueOnce(makeEvent())
      .mockRejectedValueOnce(forbiddenError)

    const blockedWrapper = mount(CheckIn, { global: { stubs: STUBS } })
    await flushPromises()

    expect(blockedWrapper.find('.alert-error').text()).toContain('你不是這個活動所屬單位的管理者，無法進行報到。')

    // Also verify 403 returned during POST check-in.
    mockRequest.mockReset()
    mockRequest
      .mockResolvedValueOnce(makeEvent())
      .mockResolvedValueOnce(makeRoster())
      .mockRejectedValueOnce(forbiddenError)

    const wrapper = mount(CheckIn, { global: { stubs: STUBS } })
    await flushPromises()

    await wrapper.findAll('input[type="radio"]')[0].setValue(true)
    await wrapper.get('[data-testid="confirm-check-in"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('.alert-error').text()).toContain('你不是這個活動所屬單位的管理者，無法進行報到。')
  })

  it('disables check-in on non-event day and displays 409 CHECK_IN_UNAVAILABLE error clearly', async () => {
    // 1. Client-side guard: event is tomorrow in Taiwan time.
    mockRequest
      .mockResolvedValueOnce(
        makeEvent({
          start_time: '2026-06-16T06:00:00Z',
          end_time: '2026-06-16T09:00:00Z',
        }),
      )
      .mockResolvedValueOnce(makeRoster())

    const offDayWrapper = mount(CheckIn, { global: { stubs: STUBS } })
    await flushPromises()

    expect(offDayWrapper.text()).toContain('目前非活動當天，僅能在活動當天且結束前報到。')
    await offDayWrapper.findAll('input[type="radio"]')[0].setValue(true)
    expect(offDayWrapper.get('[data-testid="confirm-check-in"]').attributes('disabled')).toBeDefined()

    // 2. Server-side 409 CHECK_IN_UNAVAILABLE (e.g. clock skew or event just ended).
    mockRequest.mockReset()
    const unavailableError = new ApiError(
      409,
      'CHECK_IN_UNAVAILABLE',
      '僅能在活動當天且結束前報到或撤銷',
      {},
      { code: 'CHECK_IN_UNAVAILABLE', message: '僅能在活動當天且結束前報到或撤銷' },
    )
    mockRequest
      .mockResolvedValueOnce(makeEvent())
      .mockResolvedValueOnce(makeRoster())
      .mockRejectedValueOnce(unavailableError)

    const wrapper = mount(CheckIn, { global: { stubs: STUBS } })
    await flushPromises()

    await wrapper.findAll('input[type="radio"]')[0].setValue(true)
    await wrapper.get('[data-testid="confirm-check-in"]').trigger('click')
    await flushPromises()

    expect(wrapper.find('.alert-error').text()).toContain('僅能在活動當天且結束前報到或撤銷')
    wrapper.unmount()
  })

  it('shows event-ended banner automatically when clock passes end_time and handles 404 REGISTRATION_NOT_FOUND on POST', async () => {
    // 1. Start 10 seconds before event end_time (09:00:00Z).
    vi.setSystemTime(new Date('2026-06-15T08:59:50Z'))
    const notFoundError = new ApiError(
      404,
      'REGISTRATION_NOT_FOUND',
      '僅限該活動的正式報名者',
      {},
      { code: 'REGISTRATION_NOT_FOUND', message: '僅限該活動的正式報名者' },
    )
    mockRequest
      .mockResolvedValueOnce(makeEvent())
      .mockResolvedValueOnce(makeRoster())
      .mockRejectedValueOnce(notFoundError)
      .mockResolvedValue(makeRoster())

    const wrapper = mount(CheckIn, { global: { stubs: STUBS } })
    await flushPromises()

    // Select person and submit -> backend rejects with 404 REGISTRATION_NOT_FOUND.
    await wrapper.findAll('input[type="radio"]')[0].setValue(true)
    await wrapper.get('[data-testid="confirm-check-in"]').trigger('click')
    await flushPromises()
    expect(wrapper.find('.alert-error').text()).toContain('僅限該活動的正式報名者')

    // Advance 30 seconds -> reactive clock crosses end_time (09:00:00Z) and disables check-in.
    await vi.advanceTimersByTimeAsync(30000)
    await flushPromises()
    expect(wrapper.text()).toContain('活動已結束，無法進行報到。')
    expect(wrapper.get('[data-testid="confirm-check-in"]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })
})

describe('CheckIn.vue live polling (ER-US-G05)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    mockRequest.mockReset()
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('silently polls every 5000ms with active query, preserves search input, syncs count, clears selection if checked in remotely, and stops on unmount', async () => {
    const initial = makeRoster({
      checked_in_count: 1,
      check_in_used: true,
      registrations: [
        {
          ...makeRoster().registrations[0],
          attendance_status: 'present',
          checked_in_at: '2026-06-15T01:30:00Z',
        },
        makeRoster().registrations[1],
      ],
    })
    const searched = initial
    const polledUpdated = makeRoster({
      checked_in_count: 2,
      check_in_used: true,
      registrations: [
        {
          ...makeRoster().registrations[0],
          attendance_status: 'present',
          checked_in_at: '2026-06-15T01:30:00Z',
        },
        {
          ...makeRoster().registrations[1],
          attendance_status: 'present',
          checked_in_at: '2026-06-15T02:00:05Z',
        },
      ],
    })

    mockRequest
      .mockResolvedValueOnce(makeEvent())
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce(searched)
      .mockResolvedValueOnce(polledUpdated)

    const wrapper = mount(CheckIn, { global: { stubs: STUBS } })
    await flushPromises()

    expect(wrapper.text()).toContain('已報到 1 ／ 正式 2')

    // Apply a search keyword ("王小"), then select the unchecked registrant (102) and type draft text.
    await wrapper.get('#checkin-search').setValue('王小')
    await wrapper.get('form.search-panel').trigger('submit')
    await flushPromises()

    await wrapper.findAll('input[type="radio"]')[1].setValue(true)
    expect(wrapper.get('[data-testid="confirm-check-in"]').attributes('disabled')).toBeUndefined()

    // Another manager checks in registration 102 remotely; advance 5000ms to trigger poll.
    await vi.advanceTimersByTimeAsync(5000)
    await flushPromises()

    expect(mockRequest).toHaveBeenNthCalledWith(4, '/events/42/registrations?q=%E7%8E%8B%E5%B0%8F')
    expect(wrapper.text()).toContain('已報到 2 ／ 正式 2')
    // Search box text is preserved during silent poll.
    expect(wrapper.get('#checkin-search').element.value).toBe('王小')
    // Because 102 is now checked in remotely, selection is cleared and confirm button is disabled.
    expect(wrapper.get('[data-testid="confirm-check-in"]').attributes('disabled')).toBeDefined()

    // Unmount and advance 15000ms -> zero further requests.
    const callsBeforeUnmount = mockRequest.mock.calls.length
    wrapper.unmount()
    await vi.advanceTimersByTimeAsync(15000)
    await flushPromises()
    expect(mockRequest).toHaveBeenCalledTimes(callsBeforeUnmount)
  })

  it('stops polling and shows pollError when background poll receives 401, 403, or 404', async () => {
    const cases = [
      { error: new ApiError(401, 'INVALID_TOKEN', '登入已失效'), expected: '即時人數更新已停止：登入已逾時或失效' },
      { error: new ApiError(403, 'UNIT_FORBIDDEN', '無此單位管理權限'), expected: '即時人數更新已停止：無此活動所屬單位的管理權限' },
      { error: new ApiError(404, 'EVENT_NOT_FOUND', '找不到活動'), expected: '即時人數更新已停止：找不到此活動' },
    ]

    for (const { error, expected } of cases) {
      mockRequest.mockReset()
      mockRequest
        .mockResolvedValueOnce(makeEvent())
        .mockResolvedValueOnce(makeRoster())
        .mockRejectedValueOnce(error)

      const wrapper = mount(CheckIn, { global: { stubs: STUBS } })
      await flushPromises()

      // First poll hits 401/403/404 -> stops timer and renders pollError notice.
      await vi.advanceTimersByTimeAsync(5000)
      await flushPromises()
      expect(mockRequest).toHaveBeenCalledTimes(3)
      expect(wrapper.get('[data-testid="poll-error"]').text()).toContain(expected)

      // Subsequent ticks must not issue any more requests.
      await vi.advanceTimersByTimeAsync(15000)
      await flushPromises()
      expect(mockRequest).toHaveBeenCalledTimes(3)
      wrapper.unmount()
    }
  })

  it('discards stale in-flight poll response that arrives after a newer manual check-in (race condition)', async () => {
    let resolveStalePoll
    const stalePollPromise = new Promise((resolve) => {
      resolveStalePoll = resolve
    })

    mockRequest
      .mockResolvedValueOnce(makeEvent())
      .mockResolvedValueOnce(makeRoster()) // initial: 0 / 2
      .mockReturnValueOnce(stalePollPromise) // 5000ms poll starts and stays in-flight
      .mockResolvedValueOnce({
        event_id: 42,
        registration_count: 2,
        checked_in_count: 1,
        check_in_used: true,
        registration_id: 101,
        attendance_status: 'present',
      })

    const wrapper = mount(CheckIn, { global: { stubs: STUBS } })
    await flushPromises()
    expect(wrapper.text()).toContain('已報到 0 ／ 正式 2')

    // Trigger 5000ms poll -> request #3 is now in-flight.
    await vi.advanceTimersByTimeAsync(5000)
    expect(mockRequest).toHaveBeenCalledTimes(3)

    // While poll #3 is still pending, staff manually checks in registration 101.
    await wrapper.findAll('input[type="radio"]')[0].setValue(true)
    await wrapper.get('[data-testid="confirm-check-in"]').trigger('click')
    await flushPromises()

    expect(wrapper.text()).toContain('已報到 1 ／ 正式 2')
    expect(wrapper.findAll('.registrant-card')[0].text()).toContain('已報到')

    // Now the stale poll response (still 0 / 2, 101 unrecorded) arrives late.
    resolveStalePoll(makeRoster())
    await flushPromises()

    // Stale response must be discarded: UI stays 1 / 2 and 101 remains 已報到!
    expect(wrapper.text()).toContain('已報到 1 ／ 正式 2')
    expect(wrapper.findAll('.registrant-card')[0].text()).toContain('已報到')
    wrapper.unmount()
  })
})

describe('CheckIn.vue undo check-in (ER-US-G06)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(NOW)
    mockRequest.mockReset()
  })

  afterEach(() => {
    vi.clearAllTimers()
    vi.useRealTimers()
    vi.restoreAllMocks()
  })

  it('requires confirmation before undoing, skips DELETE on cancel, and restores status & decrements count on confirm', async () => {
    const rosterWithOneChecked = makeRoster({
      checked_in_count: 1,
      check_in_used: true,
      registrations: [
        {
          ...makeRoster().registrations[0],
          attendance_status: 'present',
          checked_in_at: '2026-06-15T01:45:00Z',
        },
        makeRoster().registrations[1],
      ],
    })

    mockRequest
      .mockResolvedValueOnce(makeEvent())
      .mockResolvedValueOnce(rosterWithOneChecked)
      .mockResolvedValueOnce({
        event_id: 42,
        registration_count: 2,
        checked_in_count: 0,
        check_in_used: true,
        registration_id: 101,
        attendance_status: 'unrecorded',
      })

    const confirmSpy = vi.spyOn(window, 'confirm')

    const wrapper = mount(CheckIn, { global: { stubs: STUBS } })
    await flushPromises()

    expect(wrapper.text()).toContain('已報到 1 ／ 正式 2')
    // Only the checked-in registrant (101) has an undo button.
    expect(wrapper.find('[data-testid="undo-check-in-101"]').exists()).toBe(true)
    expect(wrapper.find('[data-testid="undo-check-in-102"]').exists()).toBe(false)

    // 1. Cancel confirmation -> no DELETE sent, count and status unchanged.
    confirmSpy.mockReturnValueOnce(false)
    await wrapper.get('[data-testid="undo-check-in-101"]').trigger('click')
    await flushPromises()

    expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('王小明'))
    expect(confirmSpy).toHaveBeenCalledWith(expect.stringContaining('ming.cs@ntou.edu.tw'))
    expect(mockRequest).toHaveBeenCalledTimes(2)
    expect(wrapper.text()).toContain('已報到 1 ／ 正式 2')

    // 2. Confirm undo -> sends DELETE, restores 未報到, decrements count to 0 / 2.
    confirmSpy.mockReturnValueOnce(true)
    await wrapper.get('[data-testid="undo-check-in-101"]').trigger('click')
    await flushPromises()

    expect(mockRequest).toHaveBeenNthCalledWith(3, '/events/42/registrations/101/check-in', {
      method: 'DELETE',
    })
    expect(wrapper.text()).toContain('已報到 0 ／ 正式 2')
    expect(wrapper.find('[data-testid="undo-check-in-101"]').exists()).toBe(false)
    expect(wrapper.findAll('.registrant-card')[0].text()).toContain('未報到')
    wrapper.unmount()
  })

  it('disables undo button when event is not today', async () => {
    const rosterWithOneChecked = makeRoster({
      checked_in_count: 1,
      registrations: [
        {
          ...makeRoster().registrations[0],
          attendance_status: 'present',
          checked_in_at: '2026-06-15T01:45:00Z',
        },
      ],
    })
    mockRequest
      .mockResolvedValueOnce(
        makeEvent({
          start_time: '2026-06-14T06:00:00Z',
          end_time: '2026-06-14T09:00:00Z',
        }),
      )
      .mockResolvedValueOnce(rosterWithOneChecked)

    const wrapper = mount(CheckIn, { global: { stubs: STUBS } })
    await flushPromises()

    expect(wrapper.get('[data-testid="undo-check-in-101"]').attributes('disabled')).toBeDefined()
    wrapper.unmount()
  })
})

describe('MyEvents.vue history attendance status (ER-US-H03)', () => {
  beforeEach(() => {
    mockRequest.mockReset()
  })

  it('renders attendance badges (出席 / 缺席 / 請假 / 未記錄) and updated history note', async () => {
    mockRequest
      .mockResolvedValueOnce([]) // GET /me/events
      .mockResolvedValueOnce([
        {
          id: 1,
          name: '已出席的講座',
          start_time: '2026-05-01T02:00:00Z',
          unit: { id: 10, name: '資訊工程學系' },
          attendance_status: '出席',
        },
        {
          id: 2,
          name: '未報到記缺席的活動',
          start_time: '2026-05-02T02:00:00Z',
          unit: { id: 10, name: '資訊工程學系' },
          attendance_status: '缺席',
        },
        {
          id: 3,
          name: '請假的活動',
          start_time: '2026-05-03T02:00:00Z',
          unit: { id: 11, name: '學務處' },
          attendance_status: '請假',
        },
        {
          id: 4,
          name: '未啟用報到的活動',
          start_time: '2026-05-04T02:00:00Z',
          unit: { id: 12, name: '教務處' },
          attendance_status: '未記錄',
        },
      ]) // GET /me/events/history

    const wrapper = mount(MyEvents, { global: { stubs: STUBS } })
    await flushPromises()

    // Switch to the "歷史紀錄" tab.
    const tabs = wrapper.findAll('[role="tab"]')
    await tabs[1].trigger('click')

    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(4)

    expect(rows[0].find('.badge.badge-ok').text()).toBe('出席')
    expect(rows[1].find('.badge.badge-danger').text()).toBe('缺席')
    expect(rows[2].find('.badge.badge-info').text()).toBe('請假')
    expect(rows[3].find('.badge.badge-muted').text()).toBe('未記錄')

    expect(wrapper.text()).not.toContain('報到功能上線前')
    expect(wrapper.text()).toContain('未使用報到功能的活動，出席狀態顯示「未記錄」。')
  })
})
