// Runtime performance and accessibility guards for Fleet HQ 3D navigation (#1873).
// Enforces: prefers-reduced-motion => flat, document.hidden => pause render loop,
// webglcontextlost => 2D fallback, >33ms frame time for 2s => degrade (full -> cube-only -> flat),
// and render-on-demand idle pause.

import type {CubeFlowBridge, RenderTier} from './bridge'

export const SLOW_FRAME_MS = 33
export const SLOW_FRAME_WINDOW_MS = 2000
export const IDLE_TIMEOUT_MS = 4000

export interface FrameDegradeResult {
	nextTier: RenderTier
	degraded: boolean
}

export class FrameDegradeTracker {
	private slowStartMs: number | null = null

	reset(): void {
		this.slowStartMs = null
	}

	recordFrame(frameMs: number, nowMs: number, currentTier: RenderTier): FrameDegradeResult {
		if (currentTier === 'flat' || !Number.isFinite(frameMs) || frameMs <= SLOW_FRAME_MS) {
			this.slowStartMs = null
			return {nextTier: currentTier, degraded: false}
		}
		if (this.slowStartMs === null) {
			this.slowStartMs = nowMs
			return {nextTier: currentTier, degraded: false}
		}
		if (nowMs - this.slowStartMs >= SLOW_FRAME_WINDOW_MS) {
			this.slowStartMs = null
			const nextTier: RenderTier = currentTier === 'full' ? 'cube-only' : 'flat'
			return {nextTier, degraded: true}
		}
		return {nextTier: currentTier, degraded: false}
	}
}

export interface MediaQueryLike {
	readonly matches: boolean
	addEventListener?: (type: 'change', listener: (ev: {matches: boolean}) => void) => void
	removeEventListener?: (type: 'change', listener: (ev: {matches: boolean}) => void) => void
}

export interface VisibilityDocumentLike {
	readonly hidden: boolean
	addEventListener(type: 'visibilitychange', listener: () => void): void
	removeEventListener(type: 'visibilitychange', listener: () => void): void
}

export interface WebGLCanvasLike {
	addEventListener(type: 'webglcontextlost', listener: (ev: {preventDefault?: () => void}) => void): void
	removeEventListener(type: 'webglcontextlost', listener: (ev: {preventDefault?: () => void}) => void): void
}

export interface GuardEnvironment {
	reducedMotionQuery?: MediaQueryLike | null
	documentTarget?: VisibilityDocumentLike | null
	canvasTarget?: WebGLCanvasLike | null
	now?: () => number
}

export interface RuntimeGuardController {
	attachCanvas(canvas: WebGLCanvasLike | null): void
	recordFrame(frameMs: number, nowMs?: number): RenderTier
	markActivity(nowMs?: number): void
	shouldRenderFrame(nowMs?: number, hasActiveWake?: boolean): boolean
	isHidden(): boolean
	isReducedMotion(): boolean
	isContextLost(): boolean
	dispose(): void
}

export function createRuntimeGuards(
	bridge: CubeFlowBridge,
	env: GuardEnvironment = {},
): RuntimeGuardController {
	const now = env.now ?? (() => Date.now())
	const tracker = new FrameDegradeTracker()

	const mql: MediaQueryLike | null =
		env.reducedMotionQuery !== undefined
			? env.reducedMotionQuery
			: typeof window !== 'undefined' && typeof window.matchMedia === 'function'
				? window.matchMedia('(prefers-reduced-motion: reduce)')
				: null
	const doc: VisibilityDocumentLike | null =
		env.documentTarget !== undefined
			? env.documentTarget
			: typeof document !== 'undefined'
				? document
				: null

	let reducedMotion = Boolean(mql?.matches)
	let hidden = Boolean(doc?.hidden)
	let contextLost = false
	let lastActivityMs = now()
	let attachedCanvas: WebGLCanvasLike | null = null

	const onReducedMotionChange = (ev: {matches: boolean}): void => {
		reducedMotion = Boolean(ev.matches)
		if (reducedMotion) {
			tracker.reset()
			bridge.degrade('flat', 'reduced-motion')
		}
	}

	const onVisibilityChange = (): void => {
		hidden = Boolean(doc?.hidden)
		tracker.reset()
		if (!hidden && !reducedMotion && !contextLost && bridge.snapshot().tier !== 'flat') {
			lastActivityMs = now()
			bridge.requestFrame()
		}
	}

	const onContextLost = (ev: {preventDefault?: () => void}): void => {
		ev.preventDefault?.()
		contextLost = true
		tracker.reset()
		bridge.degrade('flat', 'context-lost')
	}

	if (reducedMotion) {
		bridge.degrade('flat', 'reduced-motion')
	}
	mql?.addEventListener?.('change', onReducedMotionChange)
	doc?.addEventListener('visibilitychange', onVisibilityChange)

	function detachCanvas(): void {
		if (attachedCanvas) {
			attachedCanvas.removeEventListener('webglcontextlost', onContextLost)
			attachedCanvas = null
		}
	}

	function attachCanvas(canvas: WebGLCanvasLike | null): void {
		detachCanvas()
		if (canvas) {
			attachedCanvas = canvas
			canvas.addEventListener('webglcontextlost', onContextLost)
		}
	}

	if (env.canvasTarget) {
		attachCanvas(env.canvasTarget)
	}

	return {
		attachCanvas,
		recordFrame(frameMs: number, nowMs: number = now()): RenderTier {
			const currentTier = bridge.snapshot().tier
			if (hidden || reducedMotion || contextLost) return currentTier
			const res = tracker.recordFrame(frameMs, nowMs, currentTier)
			if (res.degraded) {
				bridge.degrade(res.nextTier, 'slow-frame')
			}
			return res.nextTier
		},
		markActivity(nowMs: number = now()): void {
			lastActivityMs = nowMs
			if (!hidden && !reducedMotion && !contextLost && bridge.snapshot().tier !== 'flat') {
				bridge.requestFrame()
			}
		},
		shouldRenderFrame(nowMs: number = now(), hasActiveWake = false): boolean {
			if (hidden || reducedMotion || contextLost) return false
			if (bridge.snapshot().tier === 'flat') return false
			if (hasActiveWake) return true
			return nowMs - lastActivityMs < IDLE_TIMEOUT_MS
		},
		isHidden: () => hidden,
		isReducedMotion: () => reducedMotion,
		isContextLost: () => contextLost,
		dispose(): void {
			mql?.removeEventListener?.('change', onReducedMotionChange)
			doc?.removeEventListener('visibilitychange', onVisibilityChange)
			detachCanvas()
			tracker.reset()
		},
	}
}
