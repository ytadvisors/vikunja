import {describe, expect, it} from 'vitest'
import {BoxGeometry, Mesh, MeshBasicMaterial, Scene} from 'three'
import {createCardLayer, type CardLayerState} from './cardLayer'
import {CARD_LIFT_OFFSET, CARD_REST_OFFSET} from './cardLayout'
import {FIXTURE_COLUMNS} from './fixtures'

describe('createCardLayer (#1902)', () => {
	it('mounts 3D card meshes onto the cube, lifts picked card, updates dragUV in-place, and disposes cleanly', () => {
		const scene = new Scene()
		const cube = new Mesh(new BoxGeometry(2, 2, 2), new MeshBasicMaterial())
		scene.add(cube)

		const state: CardLayerState = {
			face: 'work',
			cards: [
				{id: 1000, project: 1, column: 'backlog'},
				{id: 1001, project: 1, column: 'doing'},
			],
			columns: FIXTURE_COLUMNS,
			pickedId: null,
			dragUV: null,
			hoverColumn: null,
		}

		const layer = createCardLayer(scene, cube, () => state)
		expect(cube.children).toContain(layer.group)
		expect(layer.cardMeshCount).toBe(2)
		const restMesh = layer.group.getObjectByName('fleet3d-card-1000')
		expect(restMesh?.position.z).toBeCloseTo(1 + CARD_REST_OFFSET, 4)

		state.pickedId = 1000
		state.dragUV = {u: 0.4, v: 0.6}
		state.hoverColumn = 'doing'
		layer.update()
		const pickedMesh = layer.group.getObjectByName('fleet3d-card-1000')
		expect(pickedMesh?.position.z).toBeCloseTo(1 + CARD_LIFT_OFFSET, 4)

		// Fast-path drag move keeps the exact same mesh instance while updating position
		state.dragUV = {u: 0.65, v: 0.45}
		layer.update()
		expect(layer.group.getObjectByName('fleet3d-card-1000')).toBe(pickedMesh)
		expect(pickedMesh?.position.x).toBeCloseTo(0.65 * 2 - 1, 4)

		layer.dispose()
		expect(cube.children).not.toContain(layer.group)
		expect(layer.cardMeshCount).toBe(0)
	})
})
