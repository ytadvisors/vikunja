import {defineComponent, ref} from 'vue'
import {mount} from '@vue/test-utils'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {normalizeProject, type ProjectResponse} from '@/client/queries/projects'
import {PERMISSIONS} from '@/constants/permissions'

const state = vi.hoisted(() => ({
	project: undefined as ReturnType<typeof ref<ProjectResponse>> | undefined,
	saved: [] as ProjectResponse[],
}))

vi.mock('@/i18n', () => ({i18n: {global: {t: (k: string) => k}}}))
vi.mock('@/components/input/AsyncEditor', () => ({default: defineComponent({name: 'AsyncEditor', render: () => null})}))
vi.mock('@/components/sharing/TeamSharing.vue', () => ({default: defineComponent({name: 'TeamSharing', props: ['projectId', 'userIsAdmin'], template: `<div data-test="team-sharing-stub" :data-admin="String(userIsAdmin)" />`})}))
vi.mock('@/client/queries/projects', async importOriginal => ({
	...await importOriginal<typeof import('@/client/queries/projects')>(),
	useUpdateProjectMutation: () => ({isPending: ref(false), mutateAsync: vi.fn(async (p: ProjectResponse) => { state.saved.push(p); return p })}),
}))
vi.mock('@/composables/useProject', () => ({useProject: () => ({project: state.project, isLoading: ref(false), isLoaded: ref(true), error: ref(null)})}))
vi.mock('@/composables/useProjects', () => ({useProjects: () => ({projects: {}})}))
vi.mock('@/stores/base', () => ({useBaseStore: () => ({setCurrentProject: vi.fn()})}))
vi.mock('@/composables/useTitle', () => ({useTitle: vi.fn()}))
vi.mock('@/composables/useGoBack', () => ({useGoBack: () => vi.fn()}))
vi.mock('vue-i18n', async importOriginal => ({...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({t: (k: string) => k})}))

import ProjectSettingsEdit from './ProjectSettingsEdit.vue'

const SlotStub = defineComponent({template: `<div><slot /></div>`})
const RouterLinkStub = defineComponent({props: ['to'], template: `<a><slot /></a>`})

describe('ProjectSettingsEdit project type and team association', () => {
	beforeEach(() => {
		state.project = ref(normalizeProject({id: 77, title: 'C2C', max_permission: PERMISSIONS.ADMIN, project_type: 'task'} as never))
		state.saved = []
	})

	it('updates project_type and renders TeamSharing + Manage sharing link', async () => {
		const wrapper = mount(ProjectSettingsEdit, {
			props: {projectId: 77},
			global: {
				stubs: {CreateEdit: SlotStub, FormField: SlotStub, ProjectSearch: true, ColorPicker: true, RouterLink: RouterLinkStub},
				mocks: {$t: (k: string) => k, $router: {push: vi.fn()}},
				directives: {focus: () => {}, tooltip: () => {}},
			},
		})

		expect(wrapper.find('[data-test="open-project-share"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="team-sharing-stub"]').attributes('data-admin')).toBe('true')
		await wrapper.find('input[type="radio"][value="job_c2c"]').setValue(true)
		await (wrapper.vm as unknown as {save: () => Promise<void>}).save()
		expect(state.saved[0]?.project_type).toBe('job_c2c')
	})
})
