import {describe, expect, it} from 'vitest'
import {back, createDepth, current, enterProject, MAX_DEPTH, setFace} from './depth'

describe('depth stack', () => {
	it('enters a project and Esc returns to the remembered top face', () => {
		let s = setFace(createDepth(), 'projects')
		s = enterProject(s, 7)
		expect(current(s)).toEqual({kind: 'project', project: 7, face: 'work'})
		s = back(s)
		expect(current(s)).toEqual({kind: 'top', face: 'projects'})
	})
	it('is capped at two levels and Esc at the top is a no-op', () => {
		let s = enterProject(createDepth(), 1)
		expect(enterProject(s, 2)).toBe(s)
		expect(s.levels).toHaveLength(MAX_DEPTH)
		s = back(s)
		expect(back(s)).toBe(s)
	})
})
