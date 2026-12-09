import {describe, expect, it} from 'vitest'
import {DEFAULT_FACES} from './bridge'
import type {FaceId} from './bridge'
import {FACE_ORIENTATION, IDENTITY} from './cubeNav'
import {dragRotate, easeOutCubic, nearestFace, snapTarget} from './snap'

describe('snap', () => {
	it('finds the face in front for every enabled snap orientation', () => {
		for (const f of DEFAULT_FACES.filter(x => x.enabled)) {
			expect(nearestFace(FACE_ORIENTATION[f.id as FaceId], DEFAULT_FACES)).toBe(f.id)
		}
	})
	it('never snaps to a disabled face', () => {
		// missions is disabled: its own orientation snaps elsewhere
		const f = nearestFace(FACE_ORIENTATION.missions, DEFAULT_FACES)
		expect(f).not.toBe('missions')
		expect(f).not.toBeNull()
	})
	it('a small drag snaps back, a quarter-turn drag snaps to the next face', () => {
		expect(nearestFace(dragRotate(IDENTITY, 30, 0), DEFAULT_FACES)).toBe('work')
		// +x drag turns the cube left about y, bringing the -x face (devices) forward
		expect(nearestFace(dragRotate(IDENTITY, 157, 0), DEFAULT_FACES)).toBe('devices')
		expect(snapTarget(dragRotate(IDENTITY, 157, 0), DEFAULT_FACES)).toEqual(FACE_ORIENTATION.devices)
	})
	it('eases monotonically within 0..1', () => {
		expect(easeOutCubic(0)).toBe(0)
		expect(easeOutCubic(1)).toBe(1)
		expect(easeOutCubic(0.5)).toBeGreaterThan(0.5)
		expect(easeOutCubic(2)).toBe(1)
	})
})
