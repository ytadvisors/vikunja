// Analytic sin/cos Taylor-Green + Kolmogorov flow evaluator, drag wake, uniform packer,
// and CubeFlowBridge implementation (#1873). Visual hint only; API rules decide drop validity.

import {
	MAX_DRAG_IMPULSES,
	MAX_FLOW_COLUMNS,
	type CubeFlowBridge,
	type DegradeReason,
	type DragWakeImpulse,
	type FaceId,
	type FlowColumnMetric,
	type FlowUniformSnapshot,
	type RenderTier,
} from './bridge'

const TWO_PI = Math.PI * 2
export const IMPULSE_DECAY_TAU_MS = 650
export const IMPULSE_MAX_AGE_MS = 3250

function clamp01(value: number): number {
	if (!Number.isFinite(value)) return 0
	if (value < 0) return 0
	if (value > 1) return 1
	return value
}

export interface BaseFlowSample {
	vx: number
	vy: number
	curlHint: number
}

// Divergence-free streamfunction flow: vx = dPsi/dy, vy = -dPsi/dx => d(vx)/du + d(vy)/dv == 0.
export function evaluateBaseTaylorGreen(
	u: number,
	v: number,
	timeSec: number,
	columns: readonly FlowColumnMetric[],
): BaseFlowSample {
	const count = Math.min(columns.length, MAX_FLOW_COLUMNS)
	let meanT = 0.25
	if (count > 0) {
		let sum = 0
		for (let i = 0; i < count; i++) sum += clamp01(columns[i].throughput)
		meanT = sum / count
	}
	const omega = 0.6 + meanT * 1.4
	const amp = 0.18 + meanT * 0.42
	const phaseX = TWO_PI * u - omega * timeSec
	const phaseY = TWO_PI * v
	let vx = -amp * TWO_PI * Math.cos(phaseX) * Math.sin(phaseY)
	let vy = amp * TWO_PI * Math.sin(phaseX) * Math.cos(phaseY)
	let curlHint = 0
	const k2 = TWO_PI * 2
	for (let i = 0; i < count; i++) {
		const cx = clamp01(columns[i].xNorm)
		const stall = clamp01(columns[i].stalledRatio)
		const dx = u - cx
		const eddyAmp = stall * 0.14
		vx += eddyAmp * k2 * Math.sin(k2 * dx) * Math.cos(k2 * v + timeSec * 0.7)
		vy += -eddyAmp * k2 * Math.cos(k2 * dx) * Math.sin(k2 * v + timeSec * 0.7)
		curlHint += stall * Math.exp(-dx * dx * 32)
	}
	return {vx, vy, curlHint}
}

export interface DragWakeSample {
	vx: number
	vy: number
	attractHint: number
	repelHint: number
}

export function evaluateDragWake(
	u: number,
	v: number,
	nowMs: number,
	impulses: readonly DragWakeImpulse[],
): DragWakeSample {
	let vx = 0
	let vy = 0
	let attractHint = 0
	let repelHint = 0
	const count = Math.min(impulses.length, MAX_DRAG_IMPULSES)
	for (let i = 0; i < count; i++) {
		const imp = impulses[i]
		const ageMs = nowMs - imp.timestampMs
		if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > IMPULSE_MAX_AGE_MS) continue
		const decay = Math.exp(-ageMs / IMPULSE_DECAY_TAU_MS)
		const dx = imp.x - u
		const dy = imp.y - v
		const r2 = dx * dx + dy * dy + 0.004
		const invLen = 1 / Math.sqrt(r2)
		const sign = imp.kind === 'attract' ? 1 : -1
		const g = Math.exp(-r2 * 28) * clamp01(imp.strength) * decay
		vx += (dx * invLen * sign * 1.4 + imp.vx * 0.8) * g
		vy += (dy * invLen * sign * 1.4 + imp.vy * 0.8) * g
		if (sign > 0) attractHint += g
		else repelHint += g
	}
	return {vx, vy, attractHint, repelHint}
}

export interface FlowSample {
	vx: number
	vy: number
	speed: number
	curlHint: number
	attractHint: number
	repelHint: number
}

export function evaluateFlowSample(u: number, v: number, snapshot: FlowUniformSnapshot): FlowSample {
	if (snapshot.tier !== 'full') {
		return {vx: 0, vy: 0, speed: 0, curlHint: 0, attractHint: 0, repelHint: 0}
	}
	const base = evaluateBaseTaylorGreen(u, v, snapshot.timeMs / 1000, snapshot.columns)
	const wake = evaluateDragWake(u, v, snapshot.timeMs, snapshot.impulses)
	const vx = base.vx + wake.vx
	const vy = base.vy + wake.vy
	return {
		vx,
		vy,
		speed: Math.hypot(vx, vy),
		curlHint: base.curlHint,
		attractHint: wake.attractHint,
		repelHint: wake.repelHint,
	}
}

export interface PackedFlowUniforms {
	uTime: number
	uActive: number
	uColumnCount: number
	uColumns: Float32Array
	uImpulseCount: number
	uImpulsePosVel: Float32Array
	uImpulseMeta: Float32Array
}

export function packFlowUniforms(snapshot: FlowUniformSnapshot): PackedFlowUniforms {
	const uColumns = new Float32Array(MAX_FLOW_COLUMNS * 4)
	const uImpulsePosVel = new Float32Array(MAX_DRAG_IMPULSES * 4)
	const uImpulseMeta = new Float32Array(MAX_DRAG_IMPULSES * 4)
	const colCount = Math.min(snapshot.columns.length, MAX_FLOW_COLUMNS)
	for (let i = 0; i < colCount; i++) {
		const c = snapshot.columns[i]
		uColumns[i * 4] = clamp01(c.xNorm)
		uColumns[i * 4 + 1] = clamp01(c.throughput)
		uColumns[i * 4 + 2] = clamp01(c.stalledRatio)
		uColumns[i * 4 + 3] = 0
	}
	let impCount = 0
	for (let i = 0; i < snapshot.impulses.length && impCount < MAX_DRAG_IMPULSES; i++) {
		const imp = snapshot.impulses[i]
		const ageMs = snapshot.timeMs - imp.timestampMs
		if (!Number.isFinite(ageMs) || ageMs < 0 || ageMs > IMPULSE_MAX_AGE_MS) continue
		uImpulsePosVel[impCount * 4] = clamp01(imp.x)
		uImpulsePosVel[impCount * 4 + 1] = clamp01(imp.y)
		uImpulsePosVel[impCount * 4 + 2] = Number.isFinite(imp.vx) ? imp.vx : 0
		uImpulsePosVel[impCount * 4 + 3] = Number.isFinite(imp.vy) ? imp.vy : 0
		uImpulseMeta[impCount * 4] = imp.kind === 'attract' ? 1 : -1
		uImpulseMeta[impCount * 4 + 1] = clamp01(imp.strength)
		uImpulseMeta[impCount * 4 + 2] = ageMs / 1000
		uImpulseMeta[impCount * 4 + 3] = 0
		impCount += 1
	}
	return {
		uTime: snapshot.timeMs / 1000,
		uActive: snapshot.tier === 'full' ? 1 : 0,
		uColumnCount: colCount,
		uColumns,
		uImpulseCount: impCount,
		uImpulsePosVel,
		uImpulseMeta,
	}
}

export interface CubeFlowBridgeOptions {
	initialFace?: FaceId
	initialTier?: RenderTier
	onDegrade?: (tier: RenderTier, reason: DegradeReason) => void
	onRequestFrame?: () => void
}

export interface ManagedCubeFlowBridge extends CubeFlowBridge {
	setActiveFace(face: FaceId): void
	setColumns(columns: readonly FlowColumnMetric[]): void
	setTimeMs(timeMs: number): void
	getLastDegradeReason(): DegradeReason
	hasActiveWake(nowMs: number): boolean
}

export function createCubeFlowBridge(opts: CubeFlowBridgeOptions = {}): ManagedCubeFlowBridge {
	let activeFace: FaceId = opts.initialFace ?? 'work'
	let tier: RenderTier = opts.initialTier ?? 'flat'
	let lastReason: DegradeReason = tier === 'flat' ? 'user-off' : 'none'
	let columns: FlowColumnMetric[] = []
	let impulses: DragWakeImpulse[] = []
	let timeMs = 0

	function pruneExpired(nowMs: number): void {
		impulses = impulses.filter(imp => {
			const age = nowMs - imp.timestampMs
			return Number.isFinite(age) && age >= 0 && age <= IMPULSE_MAX_AGE_MS
		})
	}

	return {
		snapshot(): FlowUniformSnapshot {
			pruneExpired(timeMs)
			return {
				activeFace,
				tier,
				columns: columns.slice(0, MAX_FLOW_COLUMNS),
				impulses: impulses.slice(-MAX_DRAG_IMPULSES),
				timeMs,
			}
		},
		pushImpulse(impulse: DragWakeImpulse): void {
			const normalized: DragWakeImpulse = {
				x: clamp01(impulse.x),
				y: clamp01(impulse.y),
				vx: Number.isFinite(impulse.vx) ? impulse.vx : 0,
				vy: Number.isFinite(impulse.vy) ? impulse.vy : 0,
				kind: impulse.kind,
				strength: clamp01(impulse.strength),
				timestampMs: impulse.timestampMs,
			}
			impulses.push(normalized)
			if (impulses.length > MAX_DRAG_IMPULSES) {
				impulses = impulses.slice(-MAX_DRAG_IMPULSES)
			}
			opts.onRequestFrame?.()
		},
		degrade(nextTier: RenderTier, reason: DegradeReason): void {
			tier = nextTier
			lastReason = reason
			opts.onDegrade?.(nextTier, reason)
			if (nextTier !== 'flat') opts.onRequestFrame?.()
		},
		requestFrame(): void {
			if (tier === 'flat') return
			opts.onRequestFrame?.()
		},
		setActiveFace(face: FaceId): void {
			activeFace = face
			if (tier !== 'flat') opts.onRequestFrame?.()
		},
		setColumns(nextCols: readonly FlowColumnMetric[]): void {
			columns = nextCols.slice(0, MAX_FLOW_COLUMNS).map(c => ({
				columnId: c.columnId,
				xNorm: clamp01(c.xNorm),
				throughput: clamp01(c.throughput),
				stalledRatio: clamp01(c.stalledRatio),
			}))
			if (tier !== 'flat') opts.onRequestFrame?.()
		},
		setTimeMs(nextTimeMs: number): void {
			timeMs = Number.isFinite(nextTimeMs) && nextTimeMs >= 0 ? nextTimeMs : timeMs
		},
		getLastDegradeReason(): DegradeReason {
			return lastReason
		},
		hasActiveWake(nowMs: number): boolean {
			pruneExpired(nowMs)
			return impulses.length > 0
		},
	}
}
