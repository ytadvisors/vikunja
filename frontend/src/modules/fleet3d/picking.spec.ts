import {describe, expect, it} from 'vitest'
import type {FaceId} from './bridge'
import {FACE_ORIENTATION, IDENTITY} from './cubeNav'
import {pickFace} from './picking'

describe('pickFace', () => {
	it('hits the centre of whichever face is snapped to the camera', () => {
		for (const f of Object.keys(FACE_ORIENTATION) as FaceId[]) {
			const h = pickFace([0, 0, 5], [0, 0, -1], FACE_ORIENTATION[f])!
			expect(h.face).toBe(f)
			expect(h.u).toBeCloseTo(0.5)
			expect(h.v).toBeCloseTo(0.5)
			expect(h.distance).toBeCloseTo(4)
		}
	})
	it('misses outside the cube and maps off-centre points to UV', () => {
		expect(pickFace([3, 0, 5], [0, 0, -1], IDENTITY)).toBeNull()
		const h = pickFace([0.5, 0.5, 5], [0, 0, -1], IDENTITY)!
		expect(h.u).toBeCloseTo(0.75)
		expect(h.v).toBeCloseTo(0.75)
	})
})
