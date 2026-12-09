import {describe, expect, it, vi} from 'vitest'

vi.mock('@/i18n', () => ({
	i18n: {global: {t: (k: string) => k}},
	checkBrowserLanguage: () => 'en',
	getBrowserLanguage: () => 'en',
	DEFAULT_LOCALE: 'en',
	isSupportedLocale: () => true,
}))

import {defaultFrontendSettings} from './userSettings'
import {normalizeUserSettings} from '@/client/queries/account'

describe('comment_sort_order default (#1801)', () => {
	it('defaults frontend_settings.comment_sort_order to desc (newest first) when unset', () => {
		expect(defaultFrontendSettings().comment_sort_order).toBe('desc')
		expect(normalizeUserSettings({}).frontend_settings.comment_sort_order).toBe('desc')
		expect(normalizeUserSettings({frontend_settings: {}}).frontend_settings.comment_sort_order).toBe('desc')
	})

	it('honors an explicit user override to asc', () => {
		const settings = normalizeUserSettings({frontend_settings: {comment_sort_order: 'asc'}})
		expect(settings.frontend_settings.comment_sort_order).toBe('asc')
	})
})
