import {defineComponent} from 'vue'
import {mount} from '@vue/test-utils'
import {describe, expect, it, vi} from 'vitest'

const vkGetSpy = vi.hoisted(() => vi.fn().mockResolvedValue([]))
vi.mock('vue-router', () => ({useRouter: () => ({push: vi.fn()})}))
vi.mock('@/fleet/api', () => ({fleetView: vi.fn().mockResolvedValue({computers: []}), vkGet: vkGetSpy}))

import ProjectRows from './ProjectRows.vue'

const RouterLinkStub = defineComponent({props: ['to'], template: `<a><slot /></a>`})

describe('ProjectRows', () => {
	it('renders plain-language project type badges and uses batched teams without N+1 calls', () => {
		vkGetSpy.mockClear()
		const wrapper = mount(ProjectRows, {
			props: {
				projects: [
					{id: 1, title: 'Core', project_type: 'task', teams: [{id: 5, name: 'fleet'}]},
					{id: 76, title: 'Prospects', project_type: 'customer', teams: [{id: 6, name: 'sales'}]},
					{id: 77, title: 'C2C', project_type: 'job_c2c', teams: []},
				],
			},
			global: {stubs: {RouterLink: RouterLinkStub}},
		})

		const badges = wrapper.findAll('[data-test="project-type-badge"]').map(b => b.text())
		expect(badges).toEqual(['Task', 'Customer', 'Job / C2C'])
		expect(wrapper.text()).toContain('fleet')
		expect(wrapper.text()).toContain('sales')
		expect(vkGetSpy).not.toHaveBeenCalled()
	})
})
