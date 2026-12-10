import {describe, expect, it} from 'vitest'
import {DEFAULT_FACES} from './bridge'
import {keyToEvent} from './keyboard'

const k = (key: string, focused: any = 'work', mod: {ctrlKey?: boolean, metaKey?: boolean} = {}) =>
	keyToEvent({key, ...mod}, focused, DEFAULT_FACES)

describe('keyboard path', () => {
	it('number keys focus enabled faces only', () => {
		expect(k('2')).toEqual({type: 'face-focus', face: 'fleet'})
		expect(k('6')).toBeNull() // missions is disabled
	})
	it('arrows wrap over enabled faces', () => {
		expect(k('ArrowLeft')).toEqual({type: 'face-focus', face: 'models'})
		expect(k('ArrowRight', 'models')).toEqual({type: 'face-focus', face: 'work'})
	})
	it('enter, escape and undo', () => {
		expect(k('Enter')).toEqual({type: 'face-enter', face: 'work', route: '/my-tasks'})
		expect(k('Escape')).toEqual({type: 'back'})
		expect(k('z', 'work', {metaKey: true})).toEqual({type: 'undo'})
		expect(k('Z', 'work', {ctrlKey: true})).toEqual({type: 'undo'})
		expect(k('x')).toBeNull()
	})
})
