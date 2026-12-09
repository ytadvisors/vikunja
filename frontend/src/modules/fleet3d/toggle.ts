// #1710 opt-in 3D/2D navigation preference and lazy dynamic-import gate (#1873).
// Default is OFF (2D renders first; zero 3D bundle download until opted in and guards pass).

import type {DegradeReason, RenderTier} from './bridge'

export const FLEET_3D_STORAGE_KEY = 'fleet.hq.3d.enabled'

export interface StorageLike {
	getItem(key: string): string | null
	setItem(key: string, value: string): void
}

export function readFleet3DPreference(storage?: StorageLike | null): boolean {
	try {
		const s = storage === undefined ? (typeof window !== 'undefined' ? window.localStorage : null) : storage
		if (!s) return false
		return s.getItem(FLEET_3D_STORAGE_KEY) === '1'
	} catch {
		return false
	}
}

export function writeFleet3DPreference(enabled: boolean, storage?: StorageLike | null): void {
	try {
		const s = storage === undefined ? (typeof window !== 'undefined' ? window.localStorage : null) : storage
		if (!s) return
		s.setItem(FLEET_3D_STORAGE_KEY, enabled ? '1' : '0')
	} catch {
		// Ignore storage quota or private-mode restrictions; in-memory state stays authoritative.
	}
}

export interface ResolveTierInput {
	userEnabled: boolean
	reducedMotion: boolean
	contextLost: boolean
	degradedTier?: RenderTier
}

export interface ResolvedTierState {
	tier: RenderTier
	reason: DegradeReason
	statusText: string
}

export function resolveEffectiveRenderTier(input: ResolveTierInput): ResolvedTierState {
	if (!input.userEnabled) {
		return {tier: 'flat', reason: 'user-off', statusText: '2D view is active (3D view is off by default).'}
	}
	if (input.reducedMotion) {
		return {
			tier: 'flat',
			reason: 'reduced-motion',
			statusText: '2D view is active because Reduce Motion is enabled on your device.',
		}
	}
	if (input.contextLost) {
		return {
			tier: 'flat',
			reason: 'context-lost',
			statusText: 'Switched back to 2D view because graphics acceleration became unavailable.',
		}
	}
	if (input.degradedTier === 'flat') {
		return {
			tier: 'flat',
			reason: 'slow-frame',
			statusText: 'Switched back to 2D view to keep Fleet HQ responsive.',
		}
	}
	if (input.degradedTier === 'cube-only') {
		return {
			tier: 'cube-only',
			reason: 'slow-frame',
			statusText: '3D cube is active (flow background paused to keep frame rate smooth).',
		}
	}
	return {tier: 'full', reason: 'none', statusText: '3D navigation with flow field is active.'}
}

export interface LazyModuleGate<T> {
	isLoaded(): boolean
	loadIfAllowed(tier: RenderTier): Promise<T | null>
	reset(): void
}

// Ensures dynamic import() never fires while 3D is off or forced flat.
export function createLazyFleet3DLoader<T>(importer: () => Promise<T>): LazyModuleGate<T> {
	let cached: T | null = null
	let inflight: Promise<T> | null = null
	return {
		isLoaded: () => cached !== null,
		async loadIfAllowed(tier: RenderTier): Promise<T | null> {
			if (tier === 'flat') return null
			if (cached !== null) return cached
			if (!inflight) {
				inflight = importer()
					.then(mod => {
						cached = mod
						return mod
					})
					.catch(err => {
						inflight = null
						throw err
					})
			}
			return inflight
		},
		reset() {
			cached = null
			inflight = null
		},
	}
}
