// Pure snap helpers for the cube (#1873), tested without WebGL.
import type {FaceDef, FaceId} from './bridge'
import type {Quat} from './cubeNav'
import {FACE_NORMALS, FACE_ORIENTATION, quatFromAxisAngle, quatMul, quatNormalize, rotateVec} from './cubeNav'

// The enabled face whose outward normal points most toward the camera (+z) under orientation q.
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

export function snapTarget(q: Quat, faces: readonly FaceDef[]): Quat | null {
	const f = nearestFace(q, faces)
	return f ? FACE_ORIENTATION[f] : null
}

// Drag rotation in screen space: horizontal drag turns about world y, vertical about world x.
export const DRAG_RADIANS_PER_PX = 0.01

export function dragRotate(q: Quat, dxPx: number, dyPx: number): Quat {
	const ry = quatFromAxisAngle([0, 1, 0], dxPx * DRAG_RADIANS_PER_PX)
	const rx = quatFromAxisAngle([1, 0, 0], dyPx * DRAG_RADIANS_PER_PX)
	return quatNormalize(quatMul(ry, quatMul(rx, q)))
}

// Ease for snap animations, 0..1 -> 0..1.
export function easeOutCubic(t: number): number {
	const c = Math.min(1, Math.max(0, t))
	return 1 - (1 - c) ** 3
}
