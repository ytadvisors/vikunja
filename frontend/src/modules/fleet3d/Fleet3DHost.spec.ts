import {describe, expect, it, vi} from 'vitest'
import {defineComponent, h} from 'vue'
import {flushPromises, mount} from '@vue/test-utils'
import Fleet3DHost from './Fleet3DHost.vue'

function makeStorage() {
	const map = new Map<string, string>()
	return {
		getItem: (k: string) => map.get(k) ?? null,
		setItem: (k: string, v: string) => { map.set(k, v) },
	}
}

describe('Fleet3DHost (#1710 / #1873)', () => {
	it('renders 2D fallback slot by default without calling loadView, then lazy-loads 3D on toggle and returns to 2D on exit', async () => {
		const Fake3D = defineComponent({
			name: 'Fake3D',
			emits: ['navigate', 'exit'],
			render() {
				return h('div', {class: 'fake-3d'}, [
					h('button', {class: 'exit-btn', onClick: () => this.$emit('exit', 'context-lost')}, 'Exit'),
				])
			},
		})
		const loadView = vi.fn(async () => ({default: Fake3D}))
		const wrapper = mount(Fleet3DHost, {
			props: {storage: makeStorage(), reducedMotion: false, loadView},
			slots: {default: '<p class="flat-2d">Flat Fleet HQ</p>'},
		})

		expect(wrapper.find('.flat-2d').exists()).toBe(true)
		expect(wrapper.find('.fake-3d').exists()).toBe(false)
		expect(loadView).not.toHaveBeenCalled()

		await wrapper.get('button.fleet3d-toggle-btn').trigger('click')
		await flushPromises()
		expect(loadView).toHaveBeenCalledTimes(1)
		expect(wrapper.find('.fake-3d').exists()).toBe(true)
		expect(wrapper.find('.flat-2d').exists()).toBe(false)

		await wrapper.get('button.exit-btn').trigger('click')
		await flushPromises()
		expect(wrapper.find('.flat-2d').exists()).toBe(true)
		expect(wrapper.get('.fleet3d-status').text()).toContain('2D view')
	})
})
