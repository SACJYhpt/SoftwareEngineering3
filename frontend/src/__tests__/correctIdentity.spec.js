import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AdminUsers from '../components/admin/AdminUsers.vue'
import router from '../router'
import { auth } from '../auth'

const { mockRequest } = vi.hoisted(() => ({
  mockRequest: vi.fn(),
}))

vi.mock('../api', () => ({
  request: (...args) => mockRequest(...args),
}))

const UNITS = [
  { id: 10, name: '資訊工程學系', kind: 'department', is_active: true },
  { id: 11, name: '舊停用系所', kind: 'department', is_active: false },
  { id: 20, name: '學務處', kind: 'office', is_active: true },
  { id: 21, name: '停用行政單位', kind: 'office', is_active: false },
  { id: 30, name: '吉他社', kind: 'club', is_active: true },
]

function makeUsersResponse(items) {
  return { items, total: items.length }
}

const STUDENT_USER = {
  id: 15,
  name: '王小明',
  email: 'ming@ntou.edu.tw',
  identity: 'student',
  role: 'member',
  department: { id: 10, name: '資訊工程學系' },
  managed_units: [],
}

describe('AdminUsers.vue + IdentityCorrectDialog.vue (ER-US-I07)', () => {
  beforeEach(() => {
    mockRequest.mockReset()
    auth.token = 'admin-token'
    auth.user = { id: 1, name: '系統管理員', role: 'admin', managed_units: [] }
  })

  it('corrects student to teacher with confirmation summary, sends grade: null, and updates row in-place without re-querying /admin/users', async () => {
    mockRequest
      .mockResolvedValueOnce(UNITS)
      .mockResolvedValueOnce(makeUsersResponse([STUDENT_USER]))
      .mockResolvedValueOnce({
        ...STUDENT_USER,
        identity: 'teacher',
        department: { id: 10, name: '資訊工程學系' },
        grade: null,
      })

    const wrapper = mount(AdminUsers)
    await flushPromises()

    await wrapper.get('[data-testid="correct-identity-15"]').trigger('click')
    const dialog = wrapper.get('[role="dialog"]')
    expect(dialog.attributes('aria-modal')).toBe('true')

    // Initially student -> grade field is shown.
    expect(wrapper.find('#correct-grade').exists()).toBe(true)

    // Switch to teacher -> grade field hides, department 10 stays valid.
    await wrapper.get('#correct-identity').setValue('teacher')
    expect(wrapper.find('#correct-grade').exists()).toBe(false)
    expect(wrapper.get('#correct-department').element.value).toBe('10')

    // Proceed to step 2 confirmation summary.
    await wrapper.get('[role="dialog"] form').trigger('submit')
    expect(dialog.text()).toContain('學生（資訊工程學系）')
    expect(dialog.text()).toContain('教師（資訊工程學系）')
    expect(dialog.text()).toContain('稽核紀錄')

    // Confirm correction -> PATCH /admin/users/15/identity.
    await wrapper.get('[data-testid="identity-confirm-submit"]').trigger('click')
    await flushPromises()

    expect(mockRequest).toHaveBeenCalledTimes(3)
    expect(mockRequest).toHaveBeenNthCalledWith(3, '/admin/users/15/identity', {
      method: 'PATCH',
      body: {
        identity: 'teacher',
        department_id: 10,
        grade: null,
      },
    })

    // Dialog closes and row updates in-place to 教師 (no extra GET /admin/users call!).
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(wrapper.find('tbody tr').text()).toContain('教師')
  })

  it('filters unit options to active offices when switching student to staff and blocks submit until office is selected', async () => {
    mockRequest
      .mockResolvedValueOnce(UNITS)
      .mockResolvedValueOnce(makeUsersResponse([STUDENT_USER]))
      .mockResolvedValueOnce({
        ...STUDENT_USER,
        identity: 'staff',
        department: { id: 20, name: '學務處' },
        grade: null,
      })

    const wrapper = mount(AdminUsers)
    await flushPromises()

    await wrapper.get('[data-testid="correct-identity-15"]').trigger('click')
    await wrapper.get('#correct-identity').setValue('staff')

    // Department selection cleared because 資訊工程學系 is a department, not an office.
    const deptSelect = wrapper.get('#correct-department')
    expect(deptSelect.element.value).toBe('')

    // Only active office (學務處) is listed, excluding department, club, and inactive office.
    const optionTexts = deptSelect.findAll('option').map((o) => o.text())
    expect(optionTexts).toContain('學務處')
    expect(optionTexts).not.toContain('資訊工程學系')
    expect(optionTexts).not.toContain('停用行政單位')
    expect(optionTexts).not.toContain('吉他社')

    // Submitting without choosing an office is blocked.
    await wrapper.get('[role="dialog"] form').trigger('submit')
    expect(wrapper.get('[role="dialog"]').text()).toContain('請選擇啟用中的行政單位')
    expect(wrapper.find('[data-testid="identity-confirm-submit"]').exists()).toBe(false)

    // Select active office 20 -> proceed -> confirm.
    await deptSelect.setValue('20')
    await wrapper.get('[role="dialog"] form').trigger('submit')
    await wrapper.get('[data-testid="identity-confirm-submit"]').trigger('click')
    await flushPromises()

    expect(mockRequest).toHaveBeenNthCalledWith(3, '/admin/users/15/identity', {
      method: 'PATCH',
      body: {
        identity: 'staff',
        department_id: 20,
        grade: null,
      },
    })
    expect(wrapper.find('tbody tr').text()).toContain('行政人員')
    expect(wrapper.find('tbody tr').text()).toContain('學務處')
  })

  it('requires explicit grade selection when target identity is student and closes on Escape', async () => {
    mockRequest
      .mockResolvedValueOnce(UNITS)
      .mockResolvedValueOnce(makeUsersResponse([STUDENT_USER]))

    const wrapper = mount(AdminUsers)
    await flushPromises()

    await wrapper.get('[data-testid="correct-identity-15"]').trigger('click')
    expect(wrapper.get('#correct-grade').element.value).toBe('')

    // Without grade, form validation blocks proceeding to confirm.
    await wrapper.get('[role="dialog"] form').trigger('submit')
    expect(wrapper.get('[role="dialog"]').text()).toContain('身分別為學生時，必須選擇年級。')
    expect(wrapper.find('[data-testid="identity-confirm-submit"]').exists()).toBe(false)

    // Pressing Escape closes the dialog.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
  })

  it('refreshes current auth user if admin corrects their own identity', async () => {
    const selfAdmin = {
      id: 1,
      name: '系統管理員',
      email: 'admin@ntou.edu.tw',
      identity: 'teacher',
      role: 'admin',
      department: { id: 10, name: '資訊工程學系' },
      managed_units: [],
    }
    mockRequest
      .mockResolvedValueOnce(UNITS)
      .mockResolvedValueOnce(makeUsersResponse([selfAdmin]))
      .mockResolvedValueOnce({ ...selfAdmin, identity: 'staff', department: { id: 20, name: '學務處' } })
      .mockResolvedValueOnce({ ...selfAdmin, identity: 'staff', department: { id: 20, name: '學務處' } }) // GET /auth/me

    const wrapper = mount(AdminUsers)
    await flushPromises()

    await wrapper.get('[data-testid="correct-identity-1"]').trigger('click')
    await wrapper.get('#correct-identity').setValue('staff')
    await wrapper.get('#correct-department').setValue('20')
    await wrapper.get('[role="dialog"] form').trigger('submit')
    await wrapper.get('[data-testid="identity-confirm-submit"]').trigger('click')
    await flushPromises()

    expect(mockRequest).toHaveBeenNthCalledWith(4, '/auth/me')
    expect(auth.user.identity).toBe('staff')
  })

  it('blocks non-admin users from accessing /admin via route guard', async () => {
    const adminRoute = router.getRoutes().find((r) => r.path === '/admin')
    expect(adminRoute?.meta?.requiresAdmin).toBe(true)

    auth.token = 'member-token'
    auth.user = { id: 99, name: '一般學生', role: 'member', managed_units: [] }
    mockRequest.mockResolvedValueOnce(auth.user) // refreshUser -> /auth/me

    await router.push('/admin')
    await router.isReady()

    expect(router.currentRoute.value.path).toBe('/')
  })
})
