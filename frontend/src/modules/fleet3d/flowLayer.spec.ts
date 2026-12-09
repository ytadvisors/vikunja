import {describe, expect, it} from 'vitest'
import {Scene, ShaderMaterial, type Vector4} from 'three'
import {createCubeFlowBridge} from './flowField'
import {createFlowLayer} from './flowLayer'
import {FLOW_FRAGMENT_SHADER, FLOW_VERTEX_SHADER} from './flowShader'

describe('createFlowLayer (#1873)', () => {
	it('mounts shader plane behind the cube, syncs bridge uniforms, hides on degrade, and disposes cleanly', () => {
		const scene = new Scene()
		const bridge = createCubeFlowBridge({initialFace: 'work', initialTier: 'full'})
		bridge.setColumns([
			{columnId: 'todo', xNorm: 0.25, throughput: 0.7, stalledRatio: 0.2},
			{columnId: 'doing', xNorm: 0.75, throughput: 0.5, stalledRatio: 0.6},
		])
		bridge.pushImpulse({x: 0.4, y: 0.6, vx: 0.2, vy: -0.1, kind: 'attract', strength: 0.9, timestampMs: 1000})
		bridge.setTimeMs(1200)

		const layer = createFlowLayer(scene, bridge)
		expect(scene.children).toContain(layer.mesh)
		expect(layer.mesh.position.z).toBeLessThan(-2)
		expect(layer.mesh.visible).toBe(true)

		const mat = layer.mesh.material as ShaderMaterial
		expect(mat.vertexShader).toBe(FLOW_VERTEX_SHADER)
		expect(mat.fragmentShader).toBe(FLOW_FRAGMENT_SHADER)
		expect(mat.uniforms.uActive.value).toBe(1)
		expect(mat.uniforms.uColumnCount.value).toBe(2)
		expect(mat.uniforms.uImpulseCount.value).toBe(1)
		expect((mat.uniforms.uColumns.value as Vector4[])[0].x).toBeCloseTo(0.25)
		expect((mat.uniforms.uImpulseMeta.value as Vector4[])[0].x).toBe(1)

		// Auto-degrade out of full hides flow layer and sets uActive=0
		bridge.degrade('cube-only', 'slow-frame')
		layer.update()
		expect(layer.mesh.visible).toBe(false)
		expect(mat.uniforms.uActive.value).toBe(0)

		layer.dispose()
		expect(scene.children).not.toContain(layer.mesh)
	})
})
