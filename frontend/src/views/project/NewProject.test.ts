import {defineComponent, ref} from 'vue'
import {flushPromises, mount} from '@vue/test-utils'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {PERMISSIONS} from '@/constants/permissions'

const state = vi.hoisted(() => ({
	createProjectSpy: vi.fn(),
	createShareSpy: vi.fn(),
	updateShareSpy: vi.fn(),
	pushSpy: vi.fn(),
}))

vi.mock('@/i18n', () => ({i18n: {global: {t: (k: string) => k}}}))
vi.mock('vue-router', () => ({useRouter: () => ({push: state.pushSpy})}))
vi.mock('vue-i18n', async importOriginal => ({...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({t: (k: string) => k})}))
vi.mock('@/composables/useTitle', () => ({useTitle: vi.fn()}))
vi.mock('@/composables/useGoBack', () => ({useGoBack: () => vi.fn()}))
vi.mock('@/composables/useProjects', () => ({useProjects: () => ({hasProjects: false, projects: {}})}))
vi.mock('@/composables/useTeams', () => ({useTeamsPage: () => ({teams: ref([{id: 5, name: 'fleet'}])})}))
vi.mock('@/client/queries/projects', async importOriginal => ({
	...await importOriginal<typeof import('@/client/queries/projects')>(),
	useCreateProjectMutation: () => ({mutateAsync: state.createProjectSpy}),
}))
vi.mock('@/client/queries/projectShares', async importOriginal => ({
	...await importOriginal<typeof import('@/client/queries/projectShares')>(),
	useCreateProjectTeamShareMutation: () => ({mutateAsync: state.createShareSpy}),
	useUpdateProjectTeamShareMutation: () => ({mutateAsync: state.updateShareSpy}),
}))

import NewProject from './NewProject.vue'

const CreateEditStub = defineComponent({emits: ['create'], template: `<div><slot /><button data-test="submit-project" @click="$emit('create')">Create</button></div>`})
const FormFieldStub = defineComponent({props: ['modelValue'], emits: ['update:modelValue'], template: `<div><input v-if="modelValue !== undefined" :value="modelValue" @input="$emit('update:modelValue', $event.target.value)" /><slot /></div>`})

describe('NewProject', () => {
	beforeEach(() => {
		state.createProjectSpy.mockReset().mockResolvedValue({id: 99, title: 'Prospects'})
		state.createShareSpy.mockReset().mockResolvedValue({permission: PERMISSIONS.ADMIN})
		state.updateShareSpy.mockReset().mockResolvedValue({permission: PERMISSIONS.ADMIN})
		state.pushSpy.mockReset().mockResolvedValue(undefined)
	})

	it('submits chosen project_type and associates selected team with permission', async () => {
		const wrapper = mount(NewProject, {
			global: {
				stubs: {CreateEdit: CreateEditStub, FormField: FormFieldStub, ColorPicker: true, ProjectSearch: true},
				mocks: {$t: (k: string) => k},
				directives: {focus: () => {}},
			},
		})

		await wrapper.find('input:not([type="radio"])').setValue('Prospects')
		await wrapper.find('input[type="radio"][value="customer"]').setValue(true)
		await wrapper.find('[data-test="new-project-team-select"]').setValue('5')
		await wrapper.find('[data-test="new-project-team-permission"]').setValue(String(PERMISSIONS.ADMIN))
		await wrapper.find('[data-test="submit-project"]').trigger('click')
		await flushPromises()

		expect(state.createProjectSpy).toHaveBeenCalledWith(expect.objectContaining({title: 'Prospects', project_type: 'customer'}))
		expect(state.createShareSpy).toHaveBeenCalledWith({projectId: 99, teamId: 5, permission: PERMISSIONS.ADMIN})
	})
})
