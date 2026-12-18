// Event times are chosen on a 24-hour clock whatever the browser or system language is.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import DateTimeInput from '../components/DateTimeInput.vue'
import { formatDateTime } from '../format'
import { applyLocale } from '../i18n'
import { setDateTime } from './dateTime'

const open = (modelValue = '') => mount(DateTimeInput, { props: { id: 'start', label: '活動開始', modelValue } })
const last = (wrapper) => wrapper.emitted('update:modelValue')?.at(-1)[0]
const options = (wrapper, id) => wrapper.findAll(`${id} option:not([disabled])`).map((item) => item.text())

describe('24-hour date and time field', () => {
  it('offers hours 00-23 and minutes 00-59', () => {
    const wrapper = open()
    const hours = options(wrapper, '#start-hour')
    expect([hours.length, hours[0], hours[12], hours.at(-1)]).toEqual([24, '00', '12', '23'])
    const minutes = options(wrapper, '#start-minute')
    expect([minutes.length, minutes[0], minutes.at(-1)]).toEqual([60, '00', '59'])
  })

  it.each(['2030-01-12T00:00', '2030-01-12T12:00', '2030-01-12T16:04', '2030-01-12T23:59'])('returns and shows %s unchanged', async (value) => {
    const wrapper = open()
    await setDateTime(wrapper, 'start', value)
    expect(last(wrapper)).toBe(value)
    const shown = open(value)
    expect(['#start', '#start-hour', '#start-minute'].map((id) => shown.get(id).element.value))
      .toEqual([value.slice(0, 10), value.slice(11, 13), value.slice(14)])
  })

  it('fills minute 00 after the hour and stays empty until the date is chosen', async () => {
    const wrapper = open()
    await wrapper.get('#start-hour').setValue('09')
    expect(wrapper.get('#start-minute').element.value).toBe('00')
    expect(last(wrapper) || '').toBe('')
    await wrapper.get('#start').setValue('2030-01-12')
    expect(last(wrapper)).toBe('2030-01-12T09:00')
  })

  it.each([['00', '00'], ['22', '22'], ['16', '16'], ['9', '09'], ['31', '01']])('typing %s in the hour gives %s', async (keys, expected) => {
    const wrapper = open('2030-01-12T05:30')
    for (const key of keys) await wrapper.get('#start-hour').trigger('keydown', { key })
    expect(last(wrapper)).toBe(`2030-01-12T${expected}:30`)
  })

  it('becomes empty when the date is cleared but keeps the chosen time', async () => {
    const wrapper = open('2030-01-12T16:05')
    await wrapper.get('#start').setValue('')
    expect(last(wrapper)).toBe('')
    await wrapper.setProps({ modelValue: '' })
    expect(wrapper.get('#start-hour').element.value).toBe('16')
  })

  it('no page uses a browser time field, which follows the system 12-hour clock', () => {
    const src = join(process.cwd(), 'src')
    const bad = readdirSync(src, { recursive: true }).filter((file) => String(file).endsWith('.vue'))
      .filter((file) => /type="(datetime-local|time)"/.test(readFileSync(join(src, String(file)), 'utf8')))
    expect(bad).toEqual([])
  })

  it.each(['zh-TW', 'en'])('shows midnight as 00:00 and afternoon as 16:04 in %s', (language) => {
    applyLocale(language)
    expect(formatDateTime('2030-01-11T16:00:00Z')).toContain('00:00')
    expect(formatDateTime('2030-01-12T08:04:00Z')).toContain('16:04')
    applyLocale('zh-TW')
  })
})
