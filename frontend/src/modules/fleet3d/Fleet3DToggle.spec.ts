import {describe, expect, it, vi} from 'vitest'
import {mount} from '@vue/test-utils'
import Fleet3DToggle from './Fleet3DToggle.vue'

function makeStorage(initial?: Record<string, string>) {
	const map = new Map<string, string>(Object.entries(initial ?? {}))
	return {
		getItem: (k: string) => map.get(k) ?? null,
		setItem: (k: string, v: string) => { map.set(k, v) },
		map,
	}
}

describe('Fleet3DToggle (#1710 / #1873)', () => {
	it('starts off by default, hides legend, and does not trigger lazyLoader until toggled on', async () => {
		const storage = makeStorage()
		const lazyLoader = vi.fn(async () => ({ok: true}))
		const wrapper = mount(Fleet3DToggle, {props: {storage, lazyLoader}})
		const btn = wrapper.get('button.fleet3d-toggle-btn')
		expect(btn.attributes('aria-pressed')).toBe('false')
		expect(wrapper.find('details.fleet3d-legend').exists()).toBe(false)
		expect(lazyLoader).not.toHaveBeenCalled()

		await btn.trigger('click')
		expect(btn.attributes('aria-pressed')).toBe('true')
		expect(storage.map.get('fleet.hq.3d.enabled')).toBe('1')
		expect(lazyLoader).toHaveBeenCalledTimes(1)
		expect(wrapper.find('details.fleet3d-legend').exists()).toBe(true)
		expect(wrapper.findAll('details.fleet3d-legend li').length).toBe(4)
	})

	it('locks to 2D flat when reducedMotion is true even if stored preference was on', () => {
		const storage = makeStorage({'fleet.hq.3d.enabled': '1'})
		const lazyLoader = vi.fn(async () => ({ok: true}))
		const wrapper = mount(Fleet3DToggle, {props: {storage, reducedMotion: true, lazyLoader}})
		const btn = wrapper.get('button.fleet3d-toggle-btn')
		expect(btn.attributes('disabled')).toBeDefined()
		expect(btn.attributes('aria-pressed')).toBe('false')
		expect(wrapper.get('.fleet3d-status').text()).toContain('Reduce Motion')
		expect(lazyLoader).not.toHaveBeenCalled()
	})
})
