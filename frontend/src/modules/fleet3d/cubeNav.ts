// Cube navigation core (#1873): pure math and state, no rendering, so it is unit-tested without WebGL.
import type {FaceDef, FaceId} from './bridge'

export type Vec3 = [number, number, number]
export type Quat = [number, number, number, number] // x, y, z, w

export const IDENTITY: Quat = [0, 0, 0, 1]

export function quatFromAxisAngle(axis: Vec3, angle: number): Quat {
	const s = Math.sin(angle / 2)
	return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)]
}

export function quatMul(a: Quat, b: Quat): Quat {
	const [ax, ay, az, aw] = a
	const [bx, by, bz, bw] = b
	return [
		aw * bx + ax * bw + ay * bz - az * by,
		aw * by - ax * bz + ay * bw + az * bx,
		aw * bz + ax * by - ay * bx + az * bw,
		aw * bw - ax * bx - ay * by - az * bz,
	]
}

export function quatNormalize(q: Quat): Quat {
	const n = Math.hypot(q[0], q[1], q[2], q[3]) || 1
	return [q[0] / n, q[1] / n, q[2] / n, q[3] / n]
}

export function rotateVec(q: Quat, v: Vec3): Vec3 {
	const [x, y, z, w] = q
	const tx = 2 * (y * v[2] - z * v[1])
	const ty = 2 * (z * v[0] - x * v[2])
	const tz = 2 * (x * v[1] - y * v[0])
	return [
		v[0] + w * tx + (y * tz - z * ty),
		v[1] + w * ty + (z * tx - x * tz),
		v[2] + w * tz + (x * ty - y * tx),
	]
}

export function slerp(a: Quat, b: Quat, t: number): Quat {
	let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
	let c: Quat = b
	if (d < 0) {
		d = -d
		c = [-b[0], -b[1], -b[2], -b[3]]
	}
	if (d > 0.9995) {
		return quatNormalize([
			a[0] + t * (c[0] - a[0]), a[1] + t * (c[1] - a[1]),
			a[2] + t * (c[2] - a[2]), a[3] + t * (c[3] - a[3]),
		])
	}
	const th = Math.acos(d)
	const s = Math.sin(th)
	const wa = Math.sin((1 - t) * th) / s
	const wb = Math.sin(t * th) / s
	return [wa * a[0] + wb * c[0], wa * a[1] + wb * c[1], wa * a[2] + wb * c[2], wa * a[3] + wb * c[3]]
}

// Outward normal of each face in cube space; the camera looks down -z, so the front face is +z.
export const FACE_NORMALS: Record<FaceId, Vec3> = {
	work: [0, 0, 1],
	fleet: [1, 0, 0],
	projects: [0, 0, -1],
	devices: [-1, 0, 0],
	models: [0, 1, 0],
	missions: [0, -1, 0],
}

const H = Math.PI / 2
// Cube orientation that turns each face toward the camera (+z).
export const FACE_ORIENTATION: Record<FaceId, Quat> = {
	work: IDENTITY,
	fleet: quatFromAxisAngle([0, 1, 0], -H),
	projects: quatFromAxisAngle([0, 1, 0], Math.PI),
	devices: quatFromAxisAngle([0, 1, 0], H),
	models: quatFromAxisAngle([1, 0, 0], H),
	missions: quatFromAxisAngle([1, 0, 0], -H),
}

// The enabled face whose normal points most toward the camera.
export function nearestFace(q: Quat, faces: readonly FaceDef[]): FaceId | null {
	let best: FaceId | null = null
	let bestZ = -Infinity
	for (const f of faces) {
		if (!f.enabled) continue
		const z = rotateVec(q, FACE_NORMALS[f.id])[2]
		if (z > bestZ) {
			bestZ = z
			best = f.id
		}
	}
	return best
}

// Damped spring x(t) ~ A e^(-zeta omega t) cos(omega_d t), integrated semi-implicitly (stable at 60 fps).
export interface Spring { x: number, v: number }

// zeta 0.65: a springy snap, one ~7% overshoot then settle (Yomi 2026-12-09, #1873 20346). Reduced motion never runs the spring.
export function stepSpring(s: Spring, target: number, dt: number, omega = 12, zeta = 0.65): Spring {
	const a = -2 * zeta * omega * s.v - omega * omega * (s.x - target)
	const v = s.v + a * dt
	return {x: s.x + v * dt, v}
}

export type NavMode = 'cube' | 'entered' | 'flat'

export interface NavState {
	mode: NavMode
	face: FaceId
	q: Quat // target orientation; the renderer springs toward it
}

export type NavAction =
	| {type: 'select', face: FaceId}
	| {type: 'rotate', axis: Vec3, angle: number}
	| {type: 'enter'}
	| {type: 'back'}

export function initialNav(faces: readonly FaceDef[], reducedMotion: boolean): NavState {
	const face = faces.find(f => f.enabled)?.id ?? 'work'
	return {mode: reducedMotion ? 'flat' : 'cube', face, q: FACE_ORIENTATION[face]}
}

export function reduceNav(s: NavState, a: NavAction, faces: readonly FaceDef[], reducedMotion: boolean): NavState {
	const enabled = (id: FaceId) => faces.some(f => f.id === id && f.enabled)
	switch (a.type) {
		case 'select':
			if (!enabled(a.face)) return s
			return {mode: reducedMotion ? 'flat' : s.mode === 'entered' ? 'cube' : s.mode, face: a.face, q: FACE_ORIENTATION[a.face]}
		case 'rotate': {
			if (s.mode !== 'cube') return s
			const q = quatNormalize(quatMul(quatFromAxisAngle(a.axis, a.angle), s.q))
			const face = nearestFace(q, faces) ?? s.face
			return {...s, face, q: FACE_ORIENTATION[face]}
		}
		case 'enter':
			return s.mode === 'cube' ? {...s, mode: 'entered'} : s
		case 'back':
			return s.mode === 'entered' ? {...s, mode: 'cube'} : s
	}
}

const ORDER: FaceId[] = ['work', 'fleet', 'projects', 'devices', 'models', 'missions']

// Keyboard path (ruling 20259): 1-6 pick a face, arrows rotate, Enter enters, Esc goes back.
export function keyToAction(key: string): NavAction | null {
	if (/^[1-6]$/.test(key)) return {type: 'select', face: ORDER[Number(key) - 1]}
	switch (key) {
		case 'ArrowRight': return {type: 'rotate', axis: [0, 1, 0], angle: H}
		case 'ArrowLeft': return {type: 'rotate', axis: [0, 1, 0], angle: -H}
		case 'ArrowUp': return {type: 'rotate', axis: [1, 0, 0], angle: -H}
		case 'ArrowDown': return {type: 'rotate', axis: [1, 0, 0], angle: H}
		case 'Enter': return {type: 'enter'}
		case 'Escape': return {type: 'back'}
	}
	return null
}
