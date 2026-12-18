// Published documents that exist in both languages: privacy notice and FAQ (ER-US-B16).
import { request } from './api'
import { locale } from './i18n'

// Resolves to the document plus `locale`, the language its content is in. A version published
// before R4 has no English text, so its Chinese text is shown instead.
export async function fetchDocument(path) {
  if (locale.value === 'en') {
    try {
      return { ...(await request(`${path}?locale=en`, { withAuth: false })), locale: 'en' }
    } catch (e) {
      if (e.code !== 'DOCUMENT_TRANSLATION_MISSING') throw e
    }
  }
  return { ...(await request(`${path}?locale=zh-TW`, { withAuth: false })), locale: 'zh-TW' }
}
