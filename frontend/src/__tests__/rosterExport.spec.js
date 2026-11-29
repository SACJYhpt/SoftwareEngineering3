import { flushPromises, mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Roster from '../views/Roster.vue'
import { auth } from '../auth'

const { mockRoute } = vi.hoisted(() => ({
  mockRoute: { params: { id: '42' }, fullPath: '/manage/events/42/registrations' },
}))

vi.mock('vue-router', () => ({
  useRoute: () => mockRoute,
}))

const STUBS = {
  RouterLink: {
    props: ['to'],
    template: '<a :href="to"><slot /></a>',
  },
}

const EVENT = {
  id: 42,
  name: '資工系專題講座',
  status: '開放中',
  registration_count: 1,
  capacity: 30,
}

const ROSTER = {
  event_id: 42,
  registration_count: 1,
  checked_in_count: 0,
  registrations: [
    {
      registration_id: 101,
      name: '王小明',
      email: 'ming@ntou.edu.tw',
      identity: 'student',
      department: { id: 10, name: '資訊工程學系' },
      grade: 3,
      registered_at: '2026-06-01T02:00:00Z',
    },
  ],
  waitlist: [],
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

describe('Roster.vue CSV export (ER-US-G02)', () => {
  const originalCreateObjectURL = URL.createObjectURL
  const originalRevokeObjectURL = URL.revokeObjectURL
  let fetchMock
  let createObjectURLMock
  let revokeObjectURLMock

  beforeEach(() => {
    auth.token = 'manager-token'
    auth.user = { id: 5, name: '單位管理者', role: 'manager', managed_units: [{ id: 10, name: '資訊工程學系' }] }
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    createObjectURLMock = vi.fn(() => 'blob:mock-csv-url')
    revokeObjectURLMock = vi.fn()
    URL.createObjectURL = createObjectURLMock
    URL.revokeObjectURL = revokeObjectURLMock
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
    URL.createObjectURL = originalCreateObjectURL
    URL.revokeObjectURL = originalRevokeObjectURL
  })

  it('downloads UTF-8 BOM CSV with full columns, disables button while exporting, and triggers anchor download', async () => {
    let resolveCsvFetch
    const csvFetchPromise = new Promise((resolve) => {
      resolveCsvFetch = resolve
    })

    fetchMock
      .mockResolvedValueOnce(jsonResponse(EVENT))
      .mockResolvedValueOnce(jsonResponse(ROSTER))
      .mockReturnValueOnce(csvFetchPromise)

    const clickedAnchors = []
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      clickedAnchors.push({ download: this.download, href: this.href })
    })

    const wrapper = mount(Roster, { global: { stubs: STUBS } })
    await flushPromises()

    const exportBtn = wrapper.get('[data-testid="export-csv"]')
    expect(exportBtn.text()).toBe('匯出正式名單 CSV')
    expect(exportBtn.attributes('disabled')).toBeUndefined()

    // Click export -> button becomes disabled with "匯出中…" while fetch is pending.
    await exportBtn.trigger('click')
    expect(exportBtn.attributes('disabled')).toBeDefined()
    expect(exportBtn.text()).toBe('匯出中…')

    // Second click while exporting must not trigger another fetch.
    await exportBtn.trigger('click')
    expect(fetchMock).toHaveBeenCalledTimes(3)
    expect(fetchMock).toHaveBeenNthCalledWith(
      3,
      '/api/events/42/registrations.csv',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ Authorization: 'Bearer manager-token' }),
      }),
    )

    // Resolve fetch with real UTF-8 BOM (\xEF\xBB\xBF) bytes + full CSV columns.
    const csvContent = '\uFEFF姓名,身分別,系所,年級,Email\r\n王小明,學生,資訊工程學系,3,ming@ntou.edu.tw\r\n'
    const encoded = new TextEncoder().encode(csvContent)
    expect(Array.from(encoded.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf])

    resolveCsvFetch(
      new Response(encoded, {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="event-42-registrations.csv"',
        },
      }),
    )
    await flushPromises()

    // Verify Blob passed to createObjectURL preserves UTF-8 BOM and all required columns.
    expect(createObjectURLMock).toHaveBeenCalledTimes(1)
    const blob = createObjectURLMock.mock.calls[0][0]
    expect(blob).toBeInstanceOf(Blob)
    const blobBytes = new Uint8Array(await blob.arrayBuffer())
    expect(Array.from(blobBytes.slice(0, 3))).toEqual([0xef, 0xbb, 0xbf])
    const decoded = new TextDecoder('utf-8', { ignoreBOM: true }).decode(blobBytes)
    expect(decoded.startsWith('\uFEFF姓名,身分別,系所,年級,Email')).toBe(true)
    expect(decoded).toContain('王小明,學生,資訊工程學系,3,ming@ntou.edu.tw')

    // Verify <a download="event-42-registrations.csv"> was clicked and object URL revoked.
    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(clickedAnchors).toEqual([{ download: 'event-42-registrations.csv', href: 'blob:mock-csv-url' }])
    expect(revokeObjectURLMock).toHaveBeenCalledWith('blob:mock-csv-url')

    // Button re-enabled and success notice shown.
    expect(exportBtn.attributes('disabled')).toBeUndefined()
    expect(wrapper.find('.alert-ok').text()).toContain('已開始下載正式名單 CSV')
  })

  it('does not trigger download and shows permission error on 403 UNIT_FORBIDDEN', async () => {
    fetchMock
      .mockResolvedValueOnce(jsonResponse(EVENT))
      .mockResolvedValueOnce(jsonResponse(ROSTER))
      .mockResolvedValueOnce(
        jsonResponse({ detail: { code: 'UNIT_FORBIDDEN', message: '無此單位管理權限' } }, 403),
      )

    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    const wrapper = mount(Roster, { global: { stubs: STUBS } })
    await flushPromises()

    await wrapper.get('[data-testid="export-csv"]').trigger('click')
    await flushPromises()

    expect(createObjectURLMock).not.toHaveBeenCalled()
    expect(clickSpy).not.toHaveBeenCalled()
    expect(wrapper.find('.alert-error').text()).toContain('你不是這個活動所屬單位的管理者，無法匯出名單。')
  })
})
