// Click points (#1873): ray against the rotated unit cube (half-size 1), pure math so it is tested
// without WebGL. The renderer passes the camera ray; the result names the face and the face UV (0..1),
// the same UV space the flow shader and DragWakeImpulse use.
import type {FaceId} from './bridge'
import type {Quat, Vec3} from './cubeNav'
import {FACE_NORMALS, rotateVec} from './cubeNav'

export interface Hit {
	face: FaceId
	u: number
	v: number
	distance: number
}

function conj(q: Quat): Quat {
	return [-q[0], -q[1], -q[2], q[3]]
}

// Tangent axes per face (cube space) so u runs left to right and v bottom to top when the face is in front.
const TANGENTS: Record<FaceId, [Vec3, Vec3]> = {
	work: [[1, 0, 0], [0, 1, 0]],
	fleet: [[0, 0, -1], [0, 1, 0]],
	projects: [[-1, 0, 0], [0, 1, 0]],
	devices: [[0, 0, 1], [0, 1, 0]],
	models: [[1, 0, 0], [0, 0, -1]],
	missions: [[1, 0, 0], [0, 0, 1]],
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]

// origin and dir are in world space; orientation is the cube's current rotation.
export function pickFace(origin: Vec3, dir: Vec3, orientation: Quat): Hit | null {
	const inv = conj(orientation)
	const o = rotateVec(inv, origin)
	const d = rotateVec(inv, dir)
	let best: Hit | null = null
	for (const face of Object.keys(FACE_NORMALS) as FaceId[]) {
		const n = FACE_NORMALS[face]
		const denom = dot(n, d)
		if (denom >= 0) continue // only faces turned toward the ray
		const t = (1 - dot(n, o)) / denom
		if (t <= 0) continue
		const p: Vec3 = [o[0] + t * d[0], o[1] + t * d[1], o[2] + t * d[2]]
		const [tu, tv] = TANGENTS[face]
		const a = dot(p, tu)
		const b = dot(p, tv)
		if (Math.abs(a) > 1 + 1e-9 || Math.abs(b) > 1 + 1e-9) continue
		if (!best || t < best.distance) best = {face, u: (a + 1) / 2, v: (b + 1) / 2, distance: t}
	}
	return best
}
