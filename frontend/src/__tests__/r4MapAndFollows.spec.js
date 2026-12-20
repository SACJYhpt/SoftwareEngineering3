// ER-US-B12 map with a key set (embed, blocked and timed-out map service) and
// ER-US-B15 list of followed events on the My events page.
import { flushPromises, mount } from '@vue/test-utils'
import { reactive } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { auth } from '../auth'
import EventMap from '../components/EventMap.vue'
import MapPicker from '../components/MapPicker.vue'
import { emptyEventForm } from '../eventForm'
import EventDetail from '../views/EventDetail.vue'
import MyEvents from '../views/MyEvents.vue'

const { mockRequest, mockRoute, mockLoadMaps } = vi.hoisted(() => ({
  mockRequest: vi.fn(),
  mockRoute: { path: '/events/42', fullPath: '/events/42', params: { id: '42' }, query: {}, hash: '' },
  mockLoadMaps: vi.fn(),
}))

vi.mock('../maps', () => ({ MAPS_KEY: 'test-key', loadMaps: () => mockLoadMaps() }))
vi.mock('../api', async (importOriginal) => ({ ...(await importOriginal()), request: (...args) => mockRequest(...args) }))
vi.mock('vue-router', () => ({
  useRoute: () => mockRoute,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}))

const STUBS = { RouterLink: { props: ['to'], template: '<a :href="to"><slot /></a>' } }
const LOCATED = { location: '海大資工系館', latitude: 25.1503, longitude: 121.7753 }

function openEvent(overrides = {}) {
  return {
    id: 42, name: '海大資工講座', type: '講座', unit_id: 10, unit: { id: 10, name: '資訊工程學系' },
    ...LOCATED, description: '說明', contact_information: 'cs@ntou.edu.tw',
    start_time: '2030-05-15T06:00:00Z', end_time: '2030-05-15T08:00:00Z',
    registration_start: '2030-05-01T00:00:00Z', registration_deadline: '2030-05-10T00:00:00Z',
    registration_count: 3, capacity: 30, status: '開放中', my_registration_status: null, can_register: true,
    ...overrides,
  }
}

beforeEach(() => {
  mockRequest.mockReset()
  mockLoadMaps.mockReset()
  auth.token = null
  auth.user = null
})
afterEach(() => vi.useRealTimers())

describe('ER-US-B12 map service', () => {
  it('embeds a map centred on the event coordinates, shown once it has loaded', async () => {
    const wrapper = mount(EventMap, { props: { event: LOCATED } })
    const frame = wrapper.get('iframe')
    expect(frame.attributes('src')).toContain('q=25.1503%2C121.7753')
    expect(frame.attributes('src')).toContain('key=test-key')
    expect(frame.attributes('style')).toContain('display: none') // the address alone until the map is ready
    expect(wrapper.text()).toContain('海大資工系館')
    await frame.trigger('load')
    expect(frame.attributes('style') || '').not.toContain('display: none')
    expect(wrapper.get('a').attributes('href')).toBe('https://www.google.com/maps/search/?api=1&query=25.1503%2C121.7753')
    expect(wrapper.get('a').attributes('target')).toBe('_blank')
  })

  it('keeps the address and link when the map domain is blocked', async () => {
    const wrapper = mount(EventMap, { props: { event: LOCATED } })
    await wrapper.get('iframe').trigger('error')
    expect(wrapper.find('iframe').exists()).toBe(false)
    expect(wrapper.text()).toContain('海大資工系館')
    expect(wrapper.find('a').exists()).toBe(true)
  })

  it('drops the map after 8 seconds without a response', async () => {
    vi.useFakeTimers()
    const wrapper = mount(EventMap, { props: { event: LOCATED } })
    await vi.advanceTimersByTimeAsync(8000)
    expect(wrapper.find('iframe').exists()).toBe(false)
    expect(wrapper.text()).toContain('海大資工系館')
  })

  it('shows no embedded map without coordinates and searches by the location text', () => {
    const wrapper = mount(EventMap, { props: { event: { location: '海大體育館', latitude: null, longitude: null } } })
    expect(wrapper.find('iframe').exists()).toBe(false)
    expect(wrapper.get('a').attributes('href')).toContain(encodeURIComponent('海大體育館'))
  })

  it('lets a guest see the map, and a blocked map leaves registration working', async () => {
    mockRequest.mockImplementation(async (path, options = {}) => {
      if (path === '/events/42' && !options.method) return openEvent()
      if (path === '/events/42/registrations' && options.method === 'POST') return { status: 'registered', already_registered: false }
      throw new Error(`unexpected ${options.method || 'GET'} ${path}`)
    })
    const guest = mount(EventDetail, { global: { stubs: STUBS } })
    await flushPromises()
    expect(guest.find('iframe').attributes('src')).toContain('q=25.1503%2C121.7753')

    auth.token = 'token'
    auth.user = { id: 7, role: 'member', identity: 'student', grade: 2, managed_units: [] }
    const wrapper = mount(EventDetail, { global: { stubs: STUBS } })
    await flushPromises()
    await wrapper.get('iframe').trigger('error')
    expect(wrapper.text()).toContain('海大資工系館')
    const register = wrapper.get('button.btn-register')
    expect(register.attributes('disabled')).toBeUndefined()
    await register.trigger('click')
    await flushPromises()
    expect(mockRequest).toHaveBeenCalledWith('/events/42/registrations', { method: 'POST' })
    expect(wrapper.text()).toContain('報名成功')
  })

  it('lets the organizer place a point on the map and clear it', async () => {
    let onClick
    class FakeMap {
      constructor() {}
      addListener(_, handler) { onClick = handler; return { remove() {} } }
      getBounds() { return null }
      setCenter() {}
    }
    class FakeMarker { constructor({ position }) { this.position = position } setMap() {} }
    mockLoadMaps.mockResolvedValue({ Map: FakeMap, Marker: FakeMarker })
    const form = reactive(emptyEventForm(1))
    const wrapper = mount(MapPicker, { props: { form } })
    await flushPromises()
    expect(wrapper.find('[data-testid="map-canvas"]').exists()).toBe(true)

    onClick({ latLng: { lat: () => 25.15031234, lng: () => 121.77529876 } })
    await flushPromises()
    expect(form).toMatchObject({ latitude: '25.150312', longitude: '121.775299' })

    await wrapper.get('button').trigger('click') // 清除
    expect(form).toMatchObject({ latitude: '', longitude: '' })
  })

  it('falls back to typed coordinates when the map script is blocked', async () => {
    mockLoadMaps.mockRejectedValue(new Error('blocked'))
    const form = emptyEventForm(1)
    const wrapper = mount(MapPicker, { props: { form } })
    await flushPromises()
    expect(wrapper.find('[data-testid="map-canvas"]').exists()).toBe(false)
    expect(wrapper.text()).toContain('留空照常送出表單')
    await wrapper.get('[data-testid="latitude"]').setValue('25.15')
    expect(form.latitude).toBe('25.15')
  })
})

describe('ER-US-B15 followed events on My events', () => {
  beforeEach(() => {
    auth.token = 'token'
    auth.user = { id: 7, role: 'member', managed_units: [] }
  })

  it('lists followed events when the tab opens and unfollows from there', async () => {
    const followed = [
      openEvent({ id: 5, name: '春季音樂會', status: '報名未開始' }),
      openEvent({ id: 6, name: '海洋講座', status: '報名未開始' }),
    ]
    mockRequest.mockImplementation(async (path, options = {}) => {
      if (path === '/me/events' || path === '/me/events/history') return []
      if (path === '/me/follows') return followed
      if (path === '/events/5/follow' && options.method === 'DELETE') return { event_id: 5, is_following: false }
      throw new Error(`unexpected ${options.method || 'GET'} ${path}`)
    })
    const wrapper = mount(MyEvents, { global: { stubs: STUBS } })
    await flushPromises()
    expect(mockRequest).not.toHaveBeenCalledWith('/me/follows')

    await wrapper.get('[data-testid="follows-tab"]').trigger('click')
    await flushPromises()
    const rows = wrapper.findAll('[data-testid="followed-event"]')
    expect(rows.map((row) => row.find('a').text())).toEqual(['春季音樂會', '海洋講座'])
    expect(rows[0].text()).toContain('報名開始：')
    expect(rows[0].find('a').attributes('href')).toBe('/events/5')

    await rows[0].get('[data-testid="unfollow"]').trigger('click')
    await flushPromises()
    expect(mockRequest).toHaveBeenCalledWith('/events/5/follow', { method: 'DELETE' })
    expect(wrapper.findAll('[data-testid="followed-event"]')).toHaveLength(1)
    expect(wrapper.text()).toContain('已取消關注「春季音樂會」。')
  })

  it('shows an empty state when nothing is followed', async () => {
    mockRequest.mockImplementation(async (path) => (path === '/me/follows' || path.startsWith('/me/events') ? [] : null))
    const wrapper = mount(MyEvents, { global: { stubs: STUBS } })
    await flushPromises()
    await wrapper.get('[data-testid="follows-tab"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('目前沒有關注的活動。')
  })
})
