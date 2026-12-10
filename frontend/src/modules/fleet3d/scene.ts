// Fleet HQ 3D cube scene (#1873, P1). Render on demand: frames are drawn only while something
// moves. Labels are drawn locally on 2D canvases: no remote font, texture, model or CDN script.
// The canvas is aria-hidden; the flat 2D page stays the accessibility tree (keyboard.ts maps keys).
import {
	BoxGeometry, CanvasTexture, Mesh, MeshBasicMaterial, PerspectiveCamera,
	Scene, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three'
import type {FaceDef, FaceId, Fleet3DEvent} from './bridge'
import type {Quat} from './cubeNav'
import type {Spring} from './cubeNav'
import {FACE_ORIENTATION, slerp, stepSpring} from './cubeNav'
import {pickFace} from './picking'
import {dragRotate, nearestFace} from './snap'

// three's BoxGeometry material order: +x, -x, +y, -y, +z, -z (matches FACE_NORMALS in cubeNav).
const MATERIAL_ORDER: FaceId[] = ['fleet', 'devices', 'models', 'missions', 'work', 'projects']
// Spring settle threshold and the largest step fed to it (a stalled tab must not explode the spring).
const SNAP_EPS = 1e-3
const MAX_DT_S = 0.05
const CLICK_SLOP_PX = 4

function labelTexture(face: FaceDef): CanvasTexture {
	const c = document.createElement('canvas')
	c.width = c.height = 256
	const g = c.getContext('2d')!
	g.fillStyle = face.enabled ? '#0f172a' : '#334155'
	g.fillRect(0, 0, 256, 256)
	g.strokeStyle = face.enabled ? '#38bdf8' : '#64748b'
	g.lineWidth = 6
	g.strokeRect(8, 8, 240, 240)
	g.fillStyle = face.enabled ? '#e2e8f0' : '#94a3b8'
	g.font = '600 36px system-ui, sans-serif'
	g.textAlign = 'center'
	g.textBaseline = 'middle'
	g.fillText(face.label, 128, 118)
	if (!face.enabled) {
		// Status is never shown by colour alone.
		g.font = '400 22px system-ui, sans-serif'
		g.fillText('unavailable', 128, 160)
	}
	const t = new CanvasTexture(c)
	t.colorSpace = SRGBColorSpace
	return t
}

export interface CubeSceneOptions {
	canvas: HTMLCanvasElement
	faces: readonly FaceDef[]
	onEvent: (e: Fleet3DEvent) => void
	// Called after each drawn frame, for the guards' frame-time check.
	onFrame?: (frameMs: number) => void
	// Called at the start of each drawn frame with the rAF time; return true to keep drawing
	// (e.g. the flow field is alive). Without it the scene draws only while something moves.
	onTick?: (nowMs: number) => boolean
	// Optional 3D card drag hooks on the focused face (#1902 / #1873 PR 2).
	pickCardAt?: (face: FaceId, u: number, v: number) => number | null
	onCardDragMove?: (face: FaceId, u: number, v: number, vx: number, vy: number, nowMs: number) => void
	onCardDragDrop?: (face: FaceId, u: number, v: number, nowMs: number) => void
	onCardDragCancel?: () => void
}

// A drawable layer added to the cube scene (e.g. jerome-gemini's flowLayer.ts).
export interface SceneLayer {
	update(): void
	dispose(): void
}

export interface CubeScene {
	// Adds a layer; it is updated before every drawn frame and disposed with the scene.
	addLayer(make: (scene: Scene, cube: Mesh) => SceneLayer): void
	focus(face: FaceId): void
	resize(width: number, height: number): void
	requestFrame(): void
	dispose(): void
	readonly focused: FaceId
}

export function createCubeScene(opts: CubeSceneOptions): CubeScene {
	const {canvas, faces, onEvent, onFrame, onTick, pickCardAt, onCardDragMove, onCardDragDrop, onCardDragCancel} = opts
	canvas.setAttribute('aria-hidden', 'true')
	const renderer = new WebGLRenderer({canvas, antialias: true, alpha: true})
	renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
	const scene = new Scene()
	const camera = new PerspectiveCamera(40, 1, 0.1, 100)
	camera.position.set(0, 0, 5)
	camera.lookAt(0, 0, 0)

	const byId = new Map(faces.map(f => [f.id, f]))
	const materials = MATERIAL_ORDER.map(id => {
		const f = byId.get(id) ?? {id, label: id, route: '', enabled: false}
		return new MeshBasicMaterial({map: labelTexture(f), transparent: !f.enabled, opacity: f.enabled ? 1 : 0.55})
	})
	const geometry = new BoxGeometry(2, 2, 2)
	const cube = new Mesh(geometry, materials)
	scene.add(cube)
	const layers: SceneLayer[] = []

	let q: Quat = FACE_ORIENTATION.work
	let focused: FaceId = 'work'
	let anim: {from: Quat, to: Quat, s: Spring, last: number} | null = null
	let frameQueued = false
	let disposed = false

	const apply = () => cube.quaternion.set(q[0], q[1], q[2], q[3])

	function draw(now: number) {
		frameQueued = false
		if (disposed) return
		const t0 = performance.now()
		const keepAlive = onTick?.(now) ?? false
		if (anim) {
			// Springy snap (zeta 0.65): slerp is not clamped, so x > 1 overshoots past the face and back.
			const dt = Math.min(MAX_DT_S, Math.max(0, (now - anim.last) / 1000))
			anim.last = now
			anim.s = stepSpring(anim.s, 1, dt)
			q = slerp(anim.from, anim.to, anim.s.x)
			if (Math.abs(anim.s.x - 1) < SNAP_EPS && Math.abs(anim.s.v) < SNAP_EPS) {
				q = anim.to
				anim = null
			}
		}
		apply()
		for (const l of layers) l.update()
		renderer.render(scene, camera)
		onFrame?.(performance.now() - t0)
		if (anim || keepAlive) requestFrame()
	}

	function requestFrame() {
		if (frameQueued || disposed) return
		frameQueued = true
		requestAnimationFrame(draw)
	}

	function snapTo(face: FaceId) {
		const def = byId.get(face)
		if (!def || !def.enabled) return
		anim = {from: q, to: FACE_ORIENTATION[face], s: {x: 0, v: 0}, last: performance.now()}
		if (focused !== face) {
			focused = face
			onEvent({type: 'face-focus', face})
		}
		requestFrame()
	}

	function rayAt(clientX: number, clientY: number) {
		const r = canvas.getBoundingClientRect()
		const ndc = new Vector3(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1, 0.5)
		const dir = ndc.unproject(camera).sub(camera.position).normalize()
		return pickFace([camera.position.x, camera.position.y, camera.position.z], [dir.x, dir.y, dir.z], q)
	}

	let drag: {x: number, y: number, startX: number, startY: number, moved: boolean} | null = null
	let cardDrag: {face: FaceId, u: number, v: number} | null = null

	function onDown(e: PointerEvent) {
		canvas.setPointerCapture(e.pointerId)
		anim = null
		const hit = pickCardAt ? rayAt(e.clientX, e.clientY) : null
		if (hit && hit.face === focused && pickCardAt && pickCardAt(hit.face, hit.u, hit.v) !== null) {
			cardDrag = {face: hit.face, u: hit.u, v: hit.v}
			requestFrame()
			return
		}
		drag = {x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, moved: false}
	}
	function onMove(e: PointerEvent) {
		if (cardDrag) {
			const hit = rayAt(e.clientX, e.clientY)
			const nowMs = performance.now()
			if (hit && hit.face === cardDrag.face) {
				const vx = (hit.u - cardDrag.u) * 8
				const vy = (hit.v - cardDrag.v) * 8
				cardDrag.u = hit.u
				cardDrag.v = hit.v
				onCardDragMove?.(hit.face, hit.u, hit.v, vx, vy, nowMs)
			} else {
				onCardDragMove?.(cardDrag.face, -1, -1, 0, 0, nowMs)
			}
			requestFrame()
			return
		}
		if (!drag) return
		if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > CLICK_SLOP_PX) drag.moved = true
		if (!drag.moved) return
		q = dragRotate(q, e.clientX - drag.x, e.clientY - drag.y)
		drag.x = e.clientX
		drag.y = e.clientY
		requestFrame()
	}
	function onUp(e: PointerEvent) {
		if (cardDrag) {
			const active = cardDrag
			cardDrag = null
			const hit = rayAt(e.clientX, e.clientY)
			if (hit && hit.face === active.face) onCardDragDrop?.(hit.face, hit.u, hit.v, performance.now())
			else onCardDragCancel?.()
			requestFrame()
			return
		}
		if (!drag) return
		const wasDrag = drag.moved
		drag = null
		if (wasDrag) {
			const f = nearestFace(q, faces)
			if (f) snapTo(f)
			return
		}
		const hit = rayAt(e.clientX, e.clientY)
		if (hit) snapTo(hit.face)
	}
	function onCancel() {
		if (cardDrag) {
			cardDrag = null
			onCardDragCancel?.()
			requestFrame()
		}
		drag = null
	}
	function onDouble(e: MouseEvent) {
		const hit = rayAt(e.clientX, e.clientY)
		const def = hit && byId.get(hit.face)
		if (def && def.enabled) onEvent({type: 'face-enter', face: def.id, route: def.route})
	}

	canvas.addEventListener('pointerdown', onDown)
	canvas.addEventListener('pointermove', onMove)
	canvas.addEventListener('pointerup', onUp)
	canvas.addEventListener('pointercancel', onCancel)
	canvas.addEventListener('dblclick', onDouble)

	function resize(width: number, height: number) {
		renderer.setSize(width, height, false)
		camera.aspect = width / Math.max(1, height)
		camera.updateProjectionMatrix()
		requestFrame()
	}

	function dispose() {
		disposed = true
		canvas.removeEventListener('pointerdown', onDown)
		canvas.removeEventListener('pointermove', onMove)
		canvas.removeEventListener('pointerup', onUp)
		canvas.removeEventListener('pointercancel', onCancel)
		canvas.removeEventListener('dblclick', onDouble)
		for (const l of layers) l.dispose()
		layers.length = 0
		geometry.dispose()
		for (const m of materials) {
			m.map?.dispose()
			m.dispose()
		}
		renderer.dispose()
	}

	requestFrame()
	return {
		focus: snapTo,
		resize,
		requestFrame,
		dispose,
		addLayer(make) {
			if (disposed) return
			layers.push(make(scene, cube))
			requestFrame()
		},
		get focused() {
			return focused
		},
	}
}
