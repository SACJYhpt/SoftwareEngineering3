// Fills a DateTimeInput (date, hour, minute) from "2030-05-10T10:30".
export async function setDateTime(wrapper, id, value) {
  const [date, time] = value.split('T')
  const [hour, minute] = time.split(':')
  await wrapper.get(`#${id}`).setValue(date)
  await wrapper.get(`#${id}-hour`).setValue(hour)
  await wrapper.get(`#${id}-minute`).setValue(minute)
}
