import {describe, expect, it} from 'vitest'
import {DEFAULT_FACES, type FaceDef} from './bridge'
import {FACE_NORMALS, FACE_ORIENTATION, IDENTITY, initialNav, keyToAction, nearestFace, quatFromAxisAngle, reduceNav, rotateVec, slerp, stepSpring} from './cubeNav'

const ALL: FaceDef[] = DEFAULT_FACES.map(f => ({...f, enabled: true}))
const close = (a: number[], b: number[]) => a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 6))

describe('cube orientation', () => {
	it('turns every face toward the camera', () => {
		for (const f of ALL) close(rotateVec(FACE_ORIENTATION[f.id], FACE_NORMALS[f.id]), [0, 0, 1])
	})
	it('nearest face follows the orientation', () => {
		for (const f of ALL) expect(nearestFace(FACE_ORIENTATION[f.id], ALL)).toBe(f.id)
	})
	it('never snaps to a disabled face', () => {
		expect(nearestFace(FACE_ORIENTATION.missions, DEFAULT_FACES)).not.toBe('missions')
	})
	it('slerp hits both ends', () => {
		const b = quatFromAxisAngle([0, 1, 0], 1)
		close(slerp(IDENTITY, b, 0), IDENTITY)
		close(slerp(IDENTITY, b, 1), b)
	})
})

describe('spring snap', () => {
	it('snaps springy: one overshoot of 3-10%, no second above 1%, settled by step 120', () => {
		let s = {x: 0, v: 0}
		const xs: number[] = []
		for (let i = 0; i < 120; i++) {
			s = stepSpring(s, 1, 1 / 60)
			xs.push(s.x)
		}
		const peaks: number[] = []
		for (let i = 1; i < xs.length - 1; i++) {
			if (xs[i] > 1 && xs[i] > xs[i - 1] && xs[i] >= xs[i + 1]) peaks.push(xs[i])
		}
		expect(peaks.length).toBeGreaterThanOrEqual(1)
		expect(peaks[0]).toBeGreaterThan(1.03)
		expect(peaks[0]).toBeLessThan(1.10)
		for (const p of peaks.slice(1)) expect(p).toBeLessThan(1.01)
		expect(Math.abs(s.x - 1)).toBeLessThan(1e-3)
	})
})

describe('keyboard and modes', () => {
	it('1-6 select, Enter enters, Esc goes back', () => {
		let s = initialNav(DEFAULT_FACES, false)
		s = reduceNav(s, keyToAction('2')!, DEFAULT_FACES, false)
		expect(s.face).toBe('fleet')
		s = reduceNav(s, keyToAction('Enter')!, DEFAULT_FACES, false)
		expect(s.mode).toBe('entered')
		s = reduceNav(s, keyToAction('Escape')!, DEFAULT_FACES, false)
		expect(s.mode).toBe('cube')
		expect(reduceNav(s, {type: 'back'}, DEFAULT_FACES, false)).toEqual(s)
	})
	it('refuses a disabled face', () => {
		const s = initialNav(DEFAULT_FACES, false)
		expect(reduceNav(s, keyToAction('6')!, DEFAULT_FACES, false)).toEqual(s)
	})
	it('arrows rotate and snap to an enabled face', () => {
		let s = initialNav(DEFAULT_FACES, false)
		s = reduceNav(s, keyToAction('ArrowRight')!, DEFAULT_FACES, false)
		expect(s.face).toBe('devices')
		s = reduceNav(s, keyToAction('ArrowUp')!, DEFAULT_FACES, false)
		expect(s.face).not.toBe('missions')
	})
	it('reduced motion stays flat', () => {
		let s = initialNav(DEFAULT_FACES, true)
		expect(s.mode).toBe('flat')
		s = reduceNav(s, keyToAction('3')!, DEFAULT_FACES, true)
		expect(s).toMatchObject({mode: 'flat', face: 'projects'})
	})
})
