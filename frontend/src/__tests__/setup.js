import { config } from '@vue/test-utils'
import { beforeEach } from 'vitest'
import { applyLocale, i18n, tr } from '../i18n'

config.global.plugins = [i18n]
config.global.mocks = {
  ...config.global.mocks,
  $tr: tr,
}

beforeEach(() => {
  applyLocale('zh-TW')
})
