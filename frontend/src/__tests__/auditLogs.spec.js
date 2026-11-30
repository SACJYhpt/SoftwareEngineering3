import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminAuditLogs from '../components/admin/AdminAuditLogs.vue'
import Admin from '../views/Admin.vue'

const { mockRequest, mockRoute } = vi.hoisted(() => ({
  mockRequest: vi.fn(),
  mockRoute: { query: {} },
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

const UNITS = [
  { id: 10, name: '資訊工程學系', kind: 'department', is_active: true },
  { id: 20, name: '學務處', kind: 'office', is_active: true },
]

const SAMPLE_LOGS = [
  {
    id: 7,
    actor_id: 1,
    action: 'identity.correct',
    target: '15',
    recorded_at: '2026-06-15T02:00:00Z', // 2026-06-15 10:00+08:00
    details: {
      before: { identity: 'student', department_id: 10, grade: 3 },
      after: { identity: 'teacher', department_id: 10, grade: null },
    },
  },
  {
    id: 6,
    actor_id: 1,
    action: 'unit_manager.assign',
    target: '8',
    recorded_at: '2026-06-14T16:30:00Z', // 2026-06-15 00:30+08:00 (Taipei date = 2026-06-15!)
    details: { unit_id: 10 },
  },
  {
    id: 5,
    actor_id: 2,
    action: 'unit_manager.revoke',
    target: '9',
    recorded_at: '2026-06-14T05:00:00Z', // 2026-06-14 13:00+08:00
    details: { unit_id: 20 },
  },
  {
    id: 4,
    actor_id: 3,
    action: 'roster.export',
    target: '42',
    recorded_at: '2026-06-13T04:00:00Z', // 2026-06-13 12:00+08:00
    details: { registration_count: 28 },
  },
  {
    id: 3,
    actor_id: 3,
    action: 'event.cancel',
    target: '42',
    recorded_at: '2026-06-12T04:00:00Z',
    details: { reason: '颱風停班停課' },
  },
  {
    id: 2,
    actor_id: 1,
    action: 'user.search',
    target: 'users',
    recorded_at: '2026-06-11T04:00:00Z',
    details: { q: '王小明', unit_id: 10, role: 'member', page: 1, page_size: 20 },
  },
  {
    id: 1,
    actor_id: 4,
    action: 'registration.remove',
    target: '99',
    recorded_at: '2026-06-10T04:00:00Z',
    details: { event_id: 42, reason: '重複報名' },
  },
]

describe('AdminAuditLogs.vue (ER-US-J01)', () => {
  beforeEach(() => {
    mockRequest.mockReset()
    mockRoute.query = {}
  })

  it('renders all released audit actions with formatted details, is strictly read-only, and never calls /admin/users', async () => {
    mockRequest
      .mockResolvedValueOnce(UNITS)
      .mockResolvedValueOnce(SAMPLE_LOGS)

    const wrapper = mount(AdminAuditLogs)
    await flushPromises()

    // Must only call /admin/units and /admin/audit-logs, never /admin/users.
    const calledPaths = mockRequest.mock.calls.map(([path]) => path)
    expect(calledPaths).toEqual(['/admin/units', '/admin/audit-logs?page=1&page_size=100'])
    expect(calledPaths.some((path) => path.includes('/admin/users'))).toBe(false)

    // Read-only notice present; no edit or delete buttons anywhere in the component.
    expect(wrapper.text()).toContain('稽核紀錄為唯讀保存（至少保存 1 年），不可修改或刪除。')
    const buttonTexts = wrapper.findAll('button').map((btn) => btn.text())
    expect(buttonTexts.some((t) => /修改|編輯|刪除/.test(t))).toBe(false)

    const text = wrapper.text()
    // identity.correct shows before -> after with resolved unit name & grade label.
    expect(text).toContain('身分別更正')
    expect(text).toContain('修改前：學生／資訊工程學系／大學部 3 年級 → 修改後：教師／資訊工程學系')
    // Other released actions.
    expect(text).toContain('指派單位管理者')
    expect(text).toContain('指派管理單位：資訊工程學系')
    expect(text).toContain('取消單位管理者')
    expect(text).toContain('取消管理單位：學務處')
    expect(text).toContain('名單匯出')
    expect(text).toContain('匯出正式名單（共 28 筆）')
    expect(text).toContain('活動取消')
    expect(text).toContain('取消原因：颱風停班停課')
    expect(text).toContain('使用者搜尋')
    expect(text).toContain('關鍵字「王小明」')
    expect(text).toContain('移出報名者')
    expect(text).toContain('移出原因：重複報名')
  })

  it('filters by Taiwan date range, actor_id, and action (individually and combined) and validates invalid range', async () => {
    mockRequest
      .mockResolvedValueOnce(UNITS)
      .mockResolvedValueOnce(SAMPLE_LOGS)

    const wrapper = mount(AdminAuditLogs)
    await flushPromises()

    expect(wrapper.findAll('tbody tr')).toHaveLength(7)

    // 1. Date range in Asia/Taipei: 2026-06-15 includes id=7 (10:00+08) and id=6 (00:30+08, which is 2026-06-14T16:30Z).
    await wrapper.get('#audit-date-from').setValue('2026-06-15')
    await wrapper.get('#audit-date-to').setValue('2026-06-15')
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)

    // 2. Invalid date range shows error and empties table.
    await wrapper.get('#audit-date-from').setValue('2026-06-16')
    expect(wrapper.find('.alert-error').text()).toContain('開始日期不可晚於結束日期')
    expect(wrapper.findAll('tbody tr')).toHaveLength(0)

    // Reset date range.
    await wrapper.get('#audit-date-from').setValue('')
    await wrapper.get('#audit-date-to').setValue('')

    // 3. Filter by actor_id = 3 -> roster.export & event.cancel (2 rows).
    await wrapper.get('#audit-actor-id').setValue('3')
    expect(wrapper.findAll('tbody tr')).toHaveLength(2)

    // 4. Combine with action = roster.export -> 1 row.
    await wrapper.get('#audit-action').setValue('roster.export')
    const rows = wrapper.findAll('tbody tr')
    expect(rows).toHaveLength(1)
    expect(rows[0].text()).toContain('匯出正式名單（共 28 筆）')
  })

  it('paginates filtered results at 20 items per page', async () => {
    const manyLogs = Array.from({ length: 25 }, (_, i) => ({
      id: 100 - i,
      actor_id: 1,
      action: 'roster.export',
      target: String(i + 1),
      recorded_at: '2026-06-15T02:00:00Z',
      details: { registration_count: i + 1 },
    }))
    mockRequest
      .mockResolvedValueOnce(UNITS)
      .mockResolvedValueOnce(manyLogs)

    const wrapper = mount(AdminAuditLogs)
    await flushPromises()

    expect(wrapper.text()).toContain('第 1 / 2 頁')
    expect(wrapper.findAll('tbody tr')).toHaveLength(20)

    const pagerBtns = wrapper.findAll('.pager button')
    await pagerBtns[1].trigger('click') // 下一頁
    expect(wrapper.text()).toContain('第 2 / 2 頁')
    expect(wrapper.findAll('tbody tr')).toHaveLength(5)
  })

  it('shows filter scope notice when hasMoreFromServer is true, deduplicates loadMore, and keeps existing rows on loadMoreError', async () => {
    const firstBatch = Array.from({ length: 100 }, (_, i) => ({
      id: 200 - i,
      actor_id: 1,
      action: 'roster.export',
      target: String(i + 1),
      recorded_at: '2026-06-15T02:00:00Z',
      details: { registration_count: i + 1 },
    }))
    // Second batch contains 1 overlapping id (101) and 1 older id (100), total < 100 so hasMoreFromServer becomes false.
    const secondBatch = [
      firstBatch[99],
      {
        id: 100,
        actor_id: 2,
        action: 'event.cancel',
        target: '88',
        recorded_at: '2026-06-10T02:00:00Z',
        details: { reason: '場地維修' },
      },
    ]

    mockRequest
      .mockResolvedValueOnce(UNITS)
      .mockResolvedValueOnce(firstBatch)
      .mockRejectedValueOnce(new Error('暫時無法載入更早紀錄'))
      .mockResolvedValueOnce(secondBatch)

    const wrapper = mount(AdminAuditLogs)
    await flushPromises()

    // Filter active while hasMoreFromServer is true -> scope notice is displayed.
    await wrapper.get('#audit-action').setValue('roster.export')
    expect(wrapper.get('[data-testid="filter-scope-notice"]').text()).toContain(
      '目前僅在已載入的 100 筆紀錄中篩選，若需查詢更早紀錄請點擊「載入更早紀錄」。',
    )

    // First loadMore fails -> shows loadMoreError while keeping the 20 rendered rows intact.
    await wrapper.get('[data-testid="load-more-audit"]').trigger('click')
    await flushPromises()
    expect(wrapper.get('[data-testid="load-more-error"]').text()).toContain('暫時無法載入更早紀錄')
    expect(wrapper.findAll('tbody tr')).toHaveLength(20)

    // Retry loadMore succeeds -> deduplicates id 101, total loaded becomes 101, hasMoreFromServer becomes false.
    await wrapper.get('[data-testid="load-more-audit"]').trigger('click')
    await flushPromises()
    expect(mockRequest).toHaveBeenLastCalledWith('/admin/audit-logs?page=2&page_size=100')
    expect(wrapper.find('[data-testid="load-more-error"]').exists()).toBe(false)
    expect(wrapper.find('[data-testid="filter-scope-notice"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('已載入 101 筆')
  })

  it('registers 稽核紀錄 tab inside Admin.vue without calling /admin/users and supports ?tab=audit with KeepAlive', async () => {
    // Initial Admin.vue mount on default users tab only loads /admin/units (no auto /admin/users).
    mockRequest
      .mockResolvedValueOnce(UNITS)
      .mockResolvedValueOnce(UNITS)
      .mockResolvedValueOnce(SAMPLE_LOGS)

    const wrapper = mount(Admin)
    await flushPromises()

    const auditTab = wrapper.findAll('[role="tab"]').find((tab) => tab.text() === '稽核紀錄')
    const usersTab = wrapper.findAll('[role="tab"]').find((tab) => tab.text() === '使用者與權限')
    expect(auditTab).toBeDefined()
    await auditTab.trigger('click')
    await flushPromises()

    // No /admin/users call was triggered at all.
    const paths = mockRequest.mock.calls.map(([p]) => p)
    expect(paths.some((p) => p.includes('/admin/users'))).toBe(false)
    expect(wrapper.text()).toContain('稽核紀錄為唯讀保存（至少保存 1 年），不可修改或刪除。')

    // Switching back and forth uses KeepAlive and does not re-fetch audit logs.
    const countBeforeSwitch = mockRequest.mock.calls.length
    await usersTab.trigger('click')
    await auditTab.trigger('click')
    await flushPromises()
    expect(mockRequest).toHaveBeenCalledTimes(countBeforeSwitch)

    // Direct ?tab=audit opens audit tab immediately.
    mockRequest.mockReset()
    mockRoute.query = { tab: 'audit' }
    mockRequest
      .mockResolvedValueOnce(UNITS)
      .mockResolvedValueOnce(SAMPLE_LOGS)

    const directWrapper = mount(Admin)
    await flushPromises()
    expect(directWrapper.text()).toContain('稽核紀錄為唯讀保存（至少保存 1 年），不可修改或刪除。')
    expect(mockRequest.mock.calls.map(([p]) => p).some((p) => p.includes('/admin/users'))).toBe(false)
  })
})
