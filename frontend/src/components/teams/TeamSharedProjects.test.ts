import {defineComponent} from 'vue'
import {flushPromises, mount} from '@vue/test-utils'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {normalizeProject, type ProjectResponse} from '@/client/queries/projects'
import {PERMISSIONS} from '@/constants/permissions'

const state = vi.hoisted(() => ({
	projects: [] as ProjectResponse[],
	sharesByProject: {} as Record<number, Array<{id: number, name: string, permission: number}>>,
	createSpy: vi.fn(),
	updateSpy: vi.fn(),
	deleteSpy: vi.fn(),
}))

vi.mock('@/i18n', () => ({i18n: {global: {t: (k: string) => k}}}))
vi.mock('@/composables/useProjects', () => ({
	useProjects: () => ({projectsArray: state.projects}),
}))

vi.mock('@/client/generated', () => ({
	projectTeamsList: vi.fn(async ({path}: {path: {project: number}}) => ({
		data: state.sharesByProject[path.project] ?? [],
	})),
}))

vi.mock('@/client/queries/projectShares', async importOriginal => ({
	...await importOriginal<typeof import('@/client/queries/projectShares')>(),
	useCreateProjectTeamShareMutation: () => ({
		isPending: {value: false},
		mutateAsync: state.createSpy,
	}),
	useUpdateProjectTeamShareMutation: () => ({
		isPending: {value: false},
		mutateAsync: state.updateSpy,
	}),
	useDeleteProjectTeamShareMutation: () => ({
		isPending: {value: false},
		mutateAsync: state.deleteSpy,
	}),
}))

import TeamSharedProjects from './TeamSharedProjects.vue'

const CardStub = defineComponent({props: ['title'], template: `<section><h2>{{ title }}</h2><slot /></section>`})
const XButtonStub = defineComponent({props: ['disabled', 'type'], emits: ['click'], template: `<button :type="type || 'button'" :disabled="disabled" @click="$emit('click')"><slot /></button>`})
const RouterLinkStub = defineComponent({props: ['to'], template: `<a><slot /></a>`})

function mountComponent() {
	return mount(TeamSharedProjects, {
		props: {teamId: 5, teamName: 'fleet'},
		global: {
			stubs: {Card: CardStub, XButton: XButtonStub, RouterLink: RouterLinkStub},
		},
	})
}

describe('TeamSharedProjects', () => {
	beforeEach(() => {
		state.projects = [
			normalizeProject({id: 28, title: 'Engineering', max_permission: PERMISSIONS.ADMIN, project_type: 'task'} as never),
			normalizeProject({id: 76, title: 'Prospects', max_permission: PERMISSIONS.ADMIN, project_type: 'customer'} as never),
			normalizeProject({id: 77, title: 'C2C', max_permission: PERMISSIONS.READ_WRITE, project_type: 'job_c2c'} as never),
			normalizeProject({id: 78, title: 'Read Only', max_permission: PERMISSIONS.READ, project_type: 'task'} as never),
			normalizeProject({id: 79, title: 'Archived Admin', max_permission: PERMISSIONS.ADMIN, is_archived: true, project_type: 'task'} as never),
		]
		state.sharesByProject = {
			28: [{id: 5, name: 'fleet', permission: PERMISSIONS.READ}],
		}
		state.createSpy.mockReset().mockImplementation(async ({permission}) => ({permission}))
		state.updateSpy.mockReset().mockImplementation(async ({permission}) => ({permission}))
		state.deleteSpy.mockReset().mockResolvedValue(undefined)
	})

	it('lists shared projects and filters the Add picker to Admin-only unshared active projects', async () => {
		const wrapper = mountComponent()
		await flushPromises()

		expect(wrapper.find('[data-test="shared-project-row-28"]').exists()).toBe(true)
		expect(wrapper.find('[data-test="shared-project-row-76"]').exists()).toBe(false)

		const options = wrapper.findAll('[data-test="add-project-select"] option').map(o => o.text())
		expect(options.some(t => t.includes('Prospects (Customer)'))).toBe(true)
		expect(options.some(t => t.includes('C2C'))).toBe(false)
		expect(options.some(t => t.includes('Read Only'))).toBe(false)
		expect(options.some(t => t.includes('Archived Admin'))).toBe(false)
		expect(options.some(t => t.includes('Engineering'))).toBe(false)
	})

	it('adds an Admin project with chosen permission, changes permission, and removes it', async () => {
		const wrapper = mountComponent()
		await flushPromises()

		await wrapper.find('[data-test="add-project-select"]').setValue('76')
		await wrapper.find('[data-test="add-permission-select"]').setValue(String(PERMISSIONS.READ_WRITE))
		await wrapper.find('form').trigger('submit.prevent')
		await flushPromises()

		expect(state.createSpy).toHaveBeenCalledWith({projectId: 76, teamId: 5, permission: PERMISSIONS.READ_WRITE})
		expect(wrapper.find('[data-test="shared-project-row-76"]').exists()).toBe(true)

		await wrapper.find('[data-test="permission-select-28"]').setValue(String(PERMISSIONS.ADMIN))
		await flushPromises()
		expect(state.updateSpy).toHaveBeenCalledWith({projectId: 28, teamId: 5, permission: PERMISSIONS.ADMIN})

		await wrapper.find('[data-test="remove-project-28"]').trigger('click')
		await flushPromises()
		expect(state.deleteSpy).toHaveBeenCalledWith({projectId: 28, teamId: 5})
		expect(wrapper.find('[data-test="shared-project-row-28"]').exists()).toBe(false)
	})
})
