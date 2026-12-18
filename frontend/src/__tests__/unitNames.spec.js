// Units and event types are system choices (menus), so English shows their English names (ER-US-B16).
// Event names, locations and descriptions are organizer content and are never translated.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { mount } from '@vue/test-utils'
import { afterEach, describe, expect, it, vi } from 'vitest'
import EventCard from '../components/EventCard.vue'
import { formatEligibilityDescription } from '../format'
import { applyLocale, tr } from '../i18n'

vi.mock('vue-router', () => ({ useRoute: () => ({ query: {} }), useRouter: () => ({ push: vi.fn() }) }))
afterEach(() => applyLocale('zh-TW'))

const seed = readFileSync(join(process.cwd(), '../backend/init_data.py'), 'utf8')
const listOf = (name) => [...new RegExp(`^${name} = \\[([^\\]]*)\\]`, 'm').exec(seed)[1].replace(/#.*$/gm, '').matchAll(/"([^"]+)"/g)].map((m) => m[1])
const NAMES = ['ACADEMIC_UNITS', 'OFFICES', 'EVENT_TYPES'].flatMap(listOf)

describe('unit and event type names', () => {
  it('every built-in unit and event type has an English name', () => {
    applyLocale('en')
    expect(NAMES.length).toBeGreaterThan(60)
    expect(NAMES.filter((name) => /[\u3400-\u9fff]/.test(tr(name)))).toEqual([])
  })

  it('keeps names added later by an administrator unchanged', () => {
    applyLocale('en')
    expect(tr('新成立研究所')).toBe('新成立研究所')
  })

  it('translates unit and type on a card but not the organizer content', () => {
    const event = {
      id: 1, name: '海洋資料分析工作坊', type: '工作坊', location: '資工系館 101', status: '開放中', capacity: null,
      registration_count: 0, start_time: '2030-01-12T08:04:00Z', end_time: '2030-01-12T10:04:00Z', unit: { id: 27, name: '資訊工程學系' },
    }
    applyLocale('en')
    const text = mount(EventCard, { props: { event }, global: { stubs: { RouterLink: { template: '<a><slot /></a>' } } } }).text()
    for (const part of ['Workshop', 'Department of Computer Science and Engineering', '海洋資料分析工作坊', '資工系館 101']) expect(text).toContain(part)
    expect(text).not.toContain('資訊工程學系')
  })

  it('translates department names in the eligibility text from the backend', () => {
    applyLocale('en')
    const event = { eligibility_department_ids: [27, 2], eligibility_description: '系所／單位：航運管理學系／資訊工程學系' }
    expect(formatEligibilityDescription(event)).toContain('Department of Shipping and Transportation Management／Department of Computer Science and Engineering')
  })
})
