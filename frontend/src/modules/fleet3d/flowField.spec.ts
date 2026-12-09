import {describe, expect, it, vi} from 'vitest'
import {MAX_DRAG_IMPULSES, MAX_FLOW_COLUMNS, type DragWakeImpulse, type FlowColumnMetric} from './bridge'
import {
	createCubeFlowBridge,
	evaluateBaseTaylorGreen,
	evaluateDragWake,
	evaluateFlowSample,
	IMPULSE_MAX_AGE_MS,
	packFlowUniforms,
} from './flowField'
import {FLOW_LEGEND_ITEMS, FLOW_REQUIRED_UNIFORMS, getFlowShaderContract} from './flowShader'

describe('Taylor-Green sin/cos analytic flow field (#1873)', () => {
	const sampleColumns: FlowColumnMetric[] = [
		{columnId: 'todo', xNorm: 0.2, throughput: 0.8, stalledRatio: 0.1},
		{columnId: 'doing', xNorm: 0.5, throughput: 0.4, stalledRatio: 0.75},
		{columnId: 'done', xNorm: 0.85, throughput: 0.9, stalledRatio: 0.0},
	]

	it('base Taylor-Green + eddy harmonics are analytically divergence-free (div v == 0)', () => {
		const eps = 1e-5
		const points: Array<[number, number, number]> = [
			[0.17, 0.23, 0.0],
			[0.52, 0.61, 1.35],
			[0.83, 0.41, 4.2],
		]
		for (const [u, v, t] of points) {
			const dxPlus = evaluateBaseTaylorGreen(u + eps, v, t, sampleColumns)
			const dxMinus = evaluateBaseTaylorGreen(u - eps, v, t, sampleColumns)
			const dyPlus = evaluateBaseTaylorGreen(u, v + eps, t, sampleColumns)
			const dyMinus = evaluateBaseTaylorGreen(u, v - eps, t, sampleColumns)
			const dvxDu = (dxPlus.vx - dxMinus.vx) / (2 * eps)
			const dvyDv = (dyPlus.vy - dyMinus.vy) / (2 * eps)
			expect(Math.abs(dvxDu + dvyDv)).toBeLessThan(1e-4)
		}
	})

	it('higher throughput increases flow speed and stalled columns localize curlHint', () => {
		const slowCols: FlowColumnMetric[] = [{columnId: 'c1', xNorm: 0.3, throughput: 0.05, stalledRatio: 0.0}]
		const fastCols: FlowColumnMetric[] = [{columnId: 'c1', xNorm: 0.3, throughput: 0.95, stalledRatio: 0.0}]
		const slow = evaluateBaseTaylorGreen(0.15, 0.2, 0.5, slowCols)
		const fast = evaluateBaseTaylorGreen(0.15, 0.2, 0.5, fastCols)
		expect(Math.hypot(fast.vx, fast.vy)).toBeGreaterThan(Math.hypot(slow.vx, slow.vy))

		const nearStall = evaluateBaseTaylorGreen(0.5, 0.5, 1.0, sampleColumns)
		const farStall = evaluateBaseTaylorGreen(0.85, 0.5, 1.0, sampleColumns)
		expect(nearStall.curlHint).toBeGreaterThan(farStall.curlHint)
	})

	it('drag wake pulls on attract, pushes on repel, and decays with time', () => {
		const attract: DragWakeImpulse = {
			x: 0.6,
			y: 0.5,
			vx: 0,
			vy: 0,
			kind: 'attract',
			strength: 1.0,
			timestampMs: 1000,
		}
		const repel: DragWakeImpulse = {...attract, kind: 'repel'}
		const pull = evaluateDragWake(0.5, 0.5, 1000, [attract])
		const push = evaluateDragWake(0.5, 0.5, 1000, [repel])
		expect(pull.vx).toBeGreaterThan(0)
		expect(pull.attractHint).toBeGreaterThan(0)
		expect(push.vx).toBeLessThan(0)
		expect(push.repelHint).toBeGreaterThan(0)

		const later = evaluateDragWake(0.5, 0.5, 1650, [attract])
		expect(later.vx).toBeLessThan(pull.vx)

		const expired = evaluateDragWake(0.5, 0.5, 1000 + IMPULSE_MAX_AGE_MS + 10, [attract])
		expect(expired.vx).toBe(0)
		expect(expired.attractHint).toBe(0)
	})

	it('returns zero flow and uActive=0 when degraded out of full tier', () => {
		const bridge = createCubeFlowBridge({initialFace: 'work', initialTier: 'cube-only'})
		bridge.setColumns(sampleColumns)
		bridge.setTimeMs(1000)
		const snap = bridge.snapshot()
		expect(evaluateFlowSample(0.25, 0.25, snap).speed).toBe(0)
		expect(packFlowUniforms(snap).uActive).toBe(0)
	})

	it('caps columns and impulses at bridge limits and notifies frame requests', () => {
		const onFrame = vi.fn()
		const bridge = createCubeFlowBridge({initialTier: 'full', onRequestFrame: onFrame})
		const manyCols: FlowColumnMetric[] = Array.from({length: 12}, (_, i) => ({
			columnId: `c${i}`,
			xNorm: i / 12,
			throughput: 0.5,
			stalledRatio: 0.2,
		}))
		bridge.setColumns(manyCols)
		for (let i = 0; i < 12; i++) {
			bridge.pushImpulse({x: 0.5, y: 0.5, vx: 0.1, vy: 0, kind: 'attract', strength: 0.8, timestampMs: 1000 + i})
		}
		bridge.setTimeMs(1020)
		const snap = bridge.snapshot()
		expect(snap.columns.length).toBe(MAX_FLOW_COLUMNS)
		expect(snap.impulses.length).toBe(MAX_DRAG_IMPULSES)
		const packed = packFlowUniforms(snap)
		expect(packed.uColumnCount).toBe(MAX_FLOW_COLUMNS)
		expect(packed.uImpulseCount).toBe(MAX_DRAG_IMPULSES)
		expect(packed.uActive).toBe(1)
		expect(onFrame).toHaveBeenCalled()
	})

	it('shader contract declares all required uniforms, bounded loops, no textures, and plain-language legend', () => {
		const contract = getFlowShaderContract()
		expect(contract.maxColumns).toBe(MAX_FLOW_COLUMNS)
		expect(contract.maxImpulses).toBe(MAX_DRAG_IMPULSES)
		for (const u of FLOW_REQUIRED_UNIFORMS) {
			expect(contract.fragmentShader).toContain(u)
		}
		expect(contract.fragmentShader).not.toContain('texture2D')
		expect(contract.fragmentShader).not.toContain('sampler2D')
		expect(FLOW_LEGEND_ITEMS.map(i => i.id)).toEqual(['speed', 'eddy', 'attract', 'repel'])
	})
})
