import {describe, expect, it, vi} from 'vitest'
import {assertAllowedProjectId, BLOCKED_PROJECT_IDS, filterAllowedCards, isBlockedProjectId, isDataSourceAllowed, sanitizeSnapshotCard} from './crmDenylist'
import {createCubeFlowBridge} from './flowField'
import {createRuntimeGuards, IDLE_TIMEOUT_MS, SLOW_FRAME_MS, SLOW_FRAME_WINDOW_MS} from './guards'
import {createLazyFleet3DLoader, FLEET_3D_STORAGE_KEY, readFleet3DPreference, resolveEffectiveRenderTier, writeFleet3DPreference} from './toggle'

describe('Fleet HQ 3D runtime guards (#1873)', () => {
	it('forces flat immediately when prefers-reduced-motion is active or turns on later', () => {
		const bridge1 = createCubeFlowBridge({initialTier: 'full'})
		const g1 = createRuntimeGuards(bridge1, {reducedMotionQuery: {matches: true}, documentTarget: null, now: () => 1000})
		expect(bridge1.snapshot().tier).toBe('flat')
		expect(bridge1.getLastDegradeReason()).toBe('reduced-motion')
		expect(g1.shouldRenderFrame(1000)).toBe(false)
		g1.dispose()

		const listeners: Array<(ev: {matches: boolean}) => void> = []
		const mql = {
			matches: false,
			addEventListener: (_t: 'change', cb: (ev: {matches: boolean}) => void) => { listeners.push(cb) },
			removeEventListener: vi.fn(),
		}
		const bridge2 = createCubeFlowBridge({initialTier: 'full'})
		const g2 = createRuntimeGuards(bridge2, {reducedMotionQuery: mql, documentTarget: null, now: () => 1000})
		expect(bridge2.snapshot().tier).toBe('full')
		for (const cb of listeners) cb({matches: true})
		expect(bridge2.snapshot().tier).toBe('flat')
		expect(bridge2.getLastDegradeReason()).toBe('reduced-motion')
		g2.dispose()
		expect(mql.removeEventListener).toHaveBeenCalledTimes(1)
	})

	it('pauses on document.hidden and requests a frame when visible again', () => {
		let hidden = false
		const visCbs: Array<() => void> = []
		const doc = {
			get hidden() { return hidden },
			addEventListener: (_t: 'visibilitychange', cb: () => void) => { visCbs.push(cb) },
			removeEventListener: vi.fn(),
		}
		const onFrame = vi.fn()
		const bridge = createCubeFlowBridge({initialTier: 'full', onRequestFrame: onFrame})
		const guards = createRuntimeGuards(bridge, {reducedMotionQuery: {matches: false}, documentTarget: doc, now: () => 1000})
		expect(guards.shouldRenderFrame(1500)).toBe(true)
		hidden = true
		for (const cb of visCbs) cb()
		expect(guards.isHidden()).toBe(true)
		expect(guards.shouldRenderFrame(1500, true)).toBe(false)
		hidden = false
		for (const cb of visCbs) cb()
		expect(guards.shouldRenderFrame(1500)).toBe(true)
		expect(onFrame).toHaveBeenCalled()
		guards.dispose()
	})

	it('drops to flat on webglcontextlost and calls preventDefault', () => {
		const lostCbs: Array<(ev: {preventDefault?: () => void}) => void> = []
		const canvas = {
			addEventListener: (_t: 'webglcontextlost', cb: (ev: {preventDefault?: () => void}) => void) => { lostCbs.push(cb) },
			removeEventListener: vi.fn(),
		}
		const bridge = createCubeFlowBridge({initialTier: 'full'})
		const guards = createRuntimeGuards(bridge, {reducedMotionQuery: {matches: false}, documentTarget: null, canvasTarget: canvas, now: () => 1000})
		const preventDefault = vi.fn()
		for (const cb of lostCbs) cb({preventDefault})
		expect(preventDefault).toHaveBeenCalledTimes(1)
		expect(guards.isContextLost()).toBe(true)
		expect(bridge.snapshot().tier).toBe('flat')
		expect(bridge.getLastDegradeReason()).toBe('context-lost')
		guards.dispose()
		expect(canvas.removeEventListener).toHaveBeenCalledTimes(1)
	})

	it('auto-degrades full -> cube-only -> flat after >33ms sustained for 2s each, resetting on fast frames', () => {
		const bridge = createCubeFlowBridge({initialTier: 'full'})
		const guards = createRuntimeGuards(bridge, {reducedMotionQuery: {matches: false}, documentTarget: null, now: () => 0})
		// Transient slow frame interrupted by a fast frame does not degrade
		guards.recordFrame(SLOW_FRAME_MS + 5, 100)
		guards.recordFrame(SLOW_FRAME_MS + 5, 1900)
		guards.recordFrame(16, 1950)
		guards.recordFrame(SLOW_FRAME_MS + 5, 2500)
		expect(bridge.snapshot().tier).toBe('full')

		// Sustained >33ms for 2000ms drops flow first (full -> cube-only)
		guards.recordFrame(SLOW_FRAME_MS + 10, 2500 + SLOW_FRAME_WINDOW_MS)
		expect(bridge.snapshot().tier).toBe('cube-only')
		expect(bridge.getLastDegradeReason()).toBe('slow-frame')

		// Second sustained 2000ms drops to 2D flat (cube-only -> flat)
		guards.recordFrame(SLOW_FRAME_MS + 10, 5000)
		guards.recordFrame(SLOW_FRAME_MS + 10, 5000 + SLOW_FRAME_WINDOW_MS)
		expect(bridge.snapshot().tier).toBe('flat')
		guards.dispose()
	})

	it('pauses render-on-demand loop when idle unless wake is active or activity resumes', () => {
		const bridge = createCubeFlowBridge({initialTier: 'full'})
		const guards = createRuntimeGuards(bridge, {reducedMotionQuery: {matches: false}, documentTarget: null, now: () => 1000})
		expect(guards.shouldRenderFrame(1000 + IDLE_TIMEOUT_MS - 1, false)).toBe(true)
		expect(guards.shouldRenderFrame(1000 + IDLE_TIMEOUT_MS, false)).toBe(false)
		expect(guards.shouldRenderFrame(1000 + IDLE_TIMEOUT_MS, true)).toBe(true)
		guards.markActivity(6000)
		expect(guards.shouldRenderFrame(6500, false)).toBe(true)
		guards.dispose()
	})
})

describe('CRM denylist and P1 synthetic guard (#1873)', () => {
	it('blocks projects 64, 76, 77 and invalid project ids, and strips PII fields', () => {
		for (const id of BLOCKED_PROJECT_IDS) {
			expect(isBlockedProjectId(id)).toBe(true)
			expect(() => assertAllowedProjectId(id)).toThrow(/CRM\/PII denylist/)
		}
		expect(isBlockedProjectId(0)).toBe(true)
		expect(isBlockedProjectId(-5)).toBe(true)
		expect(isBlockedProjectId(42)).toBe(false)

		const res = filterAllowedCards([
			{id: 1, project: 42, column: 'todo'},
			{id: 2, project: 64, column: 'outreach'},
			{id: 3, project: 76, column: 'leads'},
			{id: 4, project: 77, column: 'crm'},
		])
		expect(res.allowed).toEqual([{id: 1, project: 42, column: 'todo'}])
		expect(res.blockedCount).toBe(3)

		expect(sanitizeSnapshotCard({id: 10, project: 64, column: 'todo', email: 'a@b.com'})).toBeNull()
		const clean = sanitizeSnapshotCard({id: 10, project: 12, column: 'doing', title: 'Secret', phone: '555-0100'})
		expect(clean).toEqual({id: 10, project: 12, column: 'doing'})
		expect(Object.keys(clean ?? {})).toEqual(['id', 'project', 'column'])

		expect(isDataSourceAllowed('synthetic', 'P1')).toBe(true)
		expect(isDataSourceAllowed('live', 'P1')).toBe(false)
		expect(isDataSourceAllowed('live', 'P2')).toBe(true)
	})
})

describe('#1710 toggle preference and lazy loader (#1873)', () => {
	it('defaults off, persists preference, and never invokes dynamic import while flat', async () => {
		const store = new Map<string, string>()
		const storage = {
			getItem: (k: string) => store.get(k) ?? null,
			setItem: (k: string, v: string) => { store.set(k, v) },
		}
		expect(readFleet3DPreference(storage)).toBe(false)
		writeFleet3DPreference(true, storage)
		expect(store.get(FLEET_3D_STORAGE_KEY)).toBe('1')
		expect(readFleet3DPreference(storage)).toBe(true)

		expect(resolveEffectiveRenderTier({userEnabled: false, reducedMotion: false, contextLost: false}).tier).toBe('flat')
		expect(resolveEffectiveRenderTier({userEnabled: true, reducedMotion: true, contextLost: false}).reason).toBe('reduced-motion')
		expect(resolveEffectiveRenderTier({userEnabled: true, reducedMotion: false, contextLost: true}).reason).toBe('context-lost')

		const importer = vi.fn(async () => ({ready: true}))
		const gate = createLazyFleet3DLoader(importer)
		expect(await gate.loadIfAllowed('flat')).toBeNull()
		expect(importer).not.toHaveBeenCalled()
		expect(gate.isLoaded()).toBe(false)

		const mod = await gate.loadIfAllowed('full')
		expect(mod).toEqual({ready: true})
		expect(importer).toHaveBeenCalledTimes(1)
		expect(gate.isLoaded()).toBe(true)
	})
})
