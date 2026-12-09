import {describe, expect, it, vi} from 'vitest'
import {mount} from '@vue/test-utils'
import {BoxGeometry, Mesh, MeshBasicMaterial, Scene} from 'three'
import {layoutCardsOnFace} from './cardLayout'
import {FIXTURE_COLUMNS, fixtureCards} from './fixtures'
import {createCubeFlowBridge} from './flowField'
import Fleet3DView from './Fleet3DView.vue'
import type {CubeScene, CubeSceneOptions, SceneLayer} from './scene'

function makeStubSceneFactory() {
	const captured: CubeSceneOptions[] = []
	const layers: SceneLayer[] = []
	const sceneObj = new Scene()
	const cubeObj = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial())
	const factory = (opts: CubeSceneOptions): CubeScene => {
		captured.push(opts)
		return {
			addLayer(make) {
				layers.push(make(sceneObj, cubeObj))
			},
			focus: vi.fn(),
			resize: vi.fn(),
			requestFrame: vi.fn(),
			dispose: () => {
				for (const l of layers) l.dispose()
			},
			focused: 'work',
		}
	}
	return {factory, captured, layers}
}

describe('Fleet3DView PR 2 card drag-and-drop, wake impulses, and flat-list parity (#1902)', () => {
	it('supports pick, Esc cancel, flat-list column move, wake impulse, and undo via button and Ctrl+Z', async () => {
		const stub = makeStubSceneFactory()
		const bridge = createCubeFlowBridge({initialFace: 'work', initialTier: 'full'})
		const wrapper = mount(Fleet3DView, {props: {sceneFactory: stub.factory, flowBridge: bridge}})
		expect(stub.layers.length).toBe(2)

		const row = wrapper.get('li[data-card-id="1000"]')
		expect(row.get('.fleet3d-card-label').text()).toContain('#1000 · backlog')
		expect(wrapper.get('button.fleet3d-undo-btn').attributes('disabled')).toBeDefined()

		// Pick via flat list, then Esc cancels pick without exiting 3D
		await row.get('button.fleet3d-pick-btn').trigger('click')
		expect(row.get('button.fleet3d-pick-btn').attributes('aria-pressed')).toBe('true')
		expect(wrapper.find('button.fleet3d-cancel-btn').exists()).toBe(true)
		await wrapper.get('.fleet3d-view').trigger('keydown', {key: 'Escape'})
		expect(wrapper.emitted('exit')).toBeUndefined()
		expect(wrapper.find('button.fleet3d-cancel-btn').exists()).toBe(false)

		// Move card #1000 from backlog -> doing via flat-list button (Enter on button must not navigate)
		const moveDoingBtn = row.get('button[aria-label="Move card #1000 to doing"]')
		await moveDoingBtn.trigger('keydown', {key: 'Enter'})
		expect(wrapper.emitted('navigate')).toBeUndefined()
		await moveDoingBtn.trigger('click')
		expect(row.get('.fleet3d-card-label').text()).toContain('#1000 · doing')
		expect(wrapper.get('button.fleet3d-undo-btn').text()).toContain('Undo (1)')
		expect(wrapper.get('.fleet3d-hint').text()).toContain('Moved card #1000 from backlog to doing.')
		expect(bridge.snapshot().impulses.length).toBeGreaterThan(0)

		// Undo via button
		await wrapper.get('button.fleet3d-undo-btn').trigger('click')
		expect(row.get('.fleet3d-card-label').text()).toContain('#1000 · backlog')
		expect(wrapper.get('button.fleet3d-undo-btn').text()).toContain('Undo (0)')

		// 3D canvas drag callbacks: pick -> drag move (repel same col, attract review) -> drop -> Ctrl+Z undo
		const opts = stub.captured[0]
		const slots = layoutCardsOnFace(fixtureCards(), FIXTURE_COLUMNS, null)
		const s0 = slots.find(s => s.card.id === 1000)
		expect(s0).toBeDefined()
		expect(opts.pickCardAt?.('work', s0!.u, s0!.v)).toBe(1000)
		opts.onCardDragMove?.('work', 0.1, 0.5, 0, 0, 1000)
		expect(bridge.snapshot().impulses.at(-1)?.kind).toBe('repel')
		opts.onCardDragMove?.('work', 0.65, 0.5, 0.3, 0, 1050)
		expect(bridge.snapshot().impulses.at(-1)?.kind).toBe('attract')
		opts.onCardDragDrop?.('work', 0.65, 0.5, 1100)
		await wrapper.vm.$nextTick()
		expect(row.get('.fleet3d-card-label').text()).toContain('#1000 · review')

		// Ctrl+Z keyboard undo reverts 3D drag move
		await wrapper.get('.fleet3d-view').trigger('keydown', {key: 'z', ctrlKey: true})
		expect(row.get('.fleet3d-card-label').text()).toContain('#1000 · backlog')
		wrapper.unmount()
	})
})
