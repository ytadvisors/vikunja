// Three.js analytic sin/cos flow-field backdrop layer (#1873).
// Plugs into scene.ts via createFlowLayer(scene, bridge) => { update(), dispose() }.
// Zero per-frame heap allocations; zero remote assets; hides mesh when tier !== 'full'.

import {Mesh, PlaneGeometry, ShaderMaterial, Vector4, type Scene} from 'three'
import {MAX_DRAG_IMPULSES, MAX_FLOW_COLUMNS, type CubeFlowBridge} from './bridge'
import {packFlowUniforms} from './flowField'
import {FLOW_FRAGMENT_SHADER, FLOW_VERTEX_SHADER} from './flowShader'

export interface FlowLayerOptions {
	width?: number
	height?: number
	z?: number
}

export interface FlowLayer {
	update(): void
	dispose(): void
	readonly mesh: Mesh
}

export function createFlowLayer(
	scene: Scene,
	bridge: CubeFlowBridge,
	opts: FlowLayerOptions = {},
): FlowLayer {
	// Camera in scene.ts sits at z=5 (FOV 40 deg); cube is 2x2x2 around origin (max corner radius ~1.73).
	// Placing a 16x10 plane at z=-3 fills ultrawide viewports behind the cube with zero intersection.
	const width = opts.width ?? 16
	const height = opts.height ?? 10
	const z = opts.z ?? -3

	const columns = Array.from({length: MAX_FLOW_COLUMNS}, () => new Vector4())
	const impulsePosVel = Array.from({length: MAX_DRAG_IMPULSES}, () => new Vector4())
	const impulseMeta = Array.from({length: MAX_DRAG_IMPULSES}, () => new Vector4())

	const uniforms = {
		uTime: {value: 0},
		uActive: {value: 0},
		uColumnCount: {value: 0},
		uColumns: {value: columns},
		uImpulseCount: {value: 0},
		uImpulsePosVel: {value: impulsePosVel},
		uImpulseMeta: {value: impulseMeta},
	}

	const geometry = new PlaneGeometry(width, height)
	const material = new ShaderMaterial({
		vertexShader: FLOW_VERTEX_SHADER,
		fragmentShader: FLOW_FRAGMENT_SHADER,
		uniforms,
		transparent: true,
		depthWrite: false,
	})
	const mesh = new Mesh(geometry, material)
	mesh.name = 'fleet3d-flow-layer'
	mesh.position.set(0, 0, z)
	mesh.renderOrder = -1
	scene.add(mesh)

	function update(): void {
		const packed = packFlowUniforms(bridge.snapshot())
		uniforms.uTime.value = packed.uTime
		uniforms.uActive.value = packed.uActive
		uniforms.uColumnCount.value = packed.uColumnCount
		uniforms.uImpulseCount.value = packed.uImpulseCount
		mesh.visible = packed.uActive > 0.5
		for (let i = 0; i < MAX_FLOW_COLUMNS; i++) {
			const o = i * 4
			columns[i].set(packed.uColumns[o], packed.uColumns[o + 1], packed.uColumns[o + 2], packed.uColumns[o + 3])
		}
		for (let i = 0; i < MAX_DRAG_IMPULSES; i++) {
			const o = i * 4
			impulsePosVel[i].set(
				packed.uImpulsePosVel[o],
				packed.uImpulsePosVel[o + 1],
				packed.uImpulsePosVel[o + 2],
				packed.uImpulsePosVel[o + 3],
			)
			impulseMeta[i].set(
				packed.uImpulseMeta[o],
				packed.uImpulseMeta[o + 1],
				packed.uImpulseMeta[o + 2],
				packed.uImpulseMeta[o + 3],
			)
		}
	}

	update()

	return {
		mesh,
		update,
		dispose(): void {
			scene.remove(mesh)
			geometry.dispose()
			material.dispose()
		},
	}
}
