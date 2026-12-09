import {defineComponent, ref} from 'vue'
import {mount} from '@vue/test-utils'
import {describe, expect, it, vi} from 'vitest'
import {PERMISSIONS} from '@/constants/permissions'

const currentProject = vi.hoisted(() => ({id: 76, title: 'Prospects', description: '', max_permission: 2}))

vi.mock('@/i18n', () => ({i18n: {global: {t: (k: string) => k}}}))
vi.mock('vue-router', () => ({useRoute: () => ({meta: {}})}))
vi.mock('vue-i18n', async importOriginal => ({...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({t: (k: string) => k})}))
vi.mock('@/stores/base', () => ({useBaseStore: () => ({background: false, menuActive: false, setKeyboardShortcutsActive: vi.fn()})}))
vi.mock('@/stores/config', () => ({useConfigStore: () => ({isProFeatureEnabled: () => false})}))
vi.mock('@/stores/auth', () => ({useAuthStore: () => ({info: {is_admin: false}, userDisplayName: 'Yomi', logout: vi.fn()})}))
vi.mock('@/composables/useCurrentProject', () => ({useCurrentProject: () => ({currentProject: ref(currentProject)})}))
vi.mock('@/composables/useLegalLinks', () => ({useLegalLinks: () => ref([])}))

import AppHeader from './AppHeader.vue'

const BaseButtonStub = defineComponent({props: ['to'], template: `<a :data-to="JSON.stringify(to)"><slot /></a>`})

describe('AppHeader visible Share control', () => {
	it('shows a visible Share button linked to project.settings.share on project pages', () => {
		currentProject.max_permission = PERMISSIONS.ADMIN
		const wrapper = mount(AppHeader, {
			global: {
				stubs: {
					BaseButton: BaseButtonStub,
					RouterLink: true, Logo: true, MenuButton: true, Icon: true,
					ProjectSettingsDropdown: true, TimerBadge: true, OpenQuickActions: true,
					Notifications: true, Dropdown: true, DropdownItem: true, UserAvatar: true,
				},
				mocks: {$t: (k: string) => k},
			},
		})

		const shareBtn = wrapper.find('[data-test="header-share-button"]')
		expect(shareBtn.exists()).toBe(true)
		expect(shareBtn.attributes('data-to')).toContain('project.settings.share')
		expect(shareBtn.attributes('data-to')).toContain('76')
	})
})
