import {describe, expect, it} from 'vitest'
import {FIXTURE_COLUMNS} from './fixtures'
import {
	buildDragWakeImpulse,
	CARD_LIFT_OFFSET,
	CARD_REST_OFFSET,
	columnAtUV,
	faceUVToCubePos,
	hitCardAtUV,
	layoutCardsOnFace,
} from './cardLayout'
import {FACE_ORIENTATION} from './cubeNav'
import {pickFace} from './picking'

describe('3D card layout, hit-testing, and drag wake (#1902)', () => {
	it('filters blocked CRM projects (#64/#76/#77) and lifts picked card along face normal', () => {
		const slots = layoutCardsOnFace(
			[
				{id: 1000, project: 1, column: 'backlog'},
				{id: 1001, project: 64, column: 'doing'},
				{id: 1002, project: 76, column: 'review'},
				{id: 1003, project: 77, column: 'done'},
				{id: 1004, project: 2, column: 'doing'},
			],
			FIXTURE_COLUMNS,
			1000,
		)
		expect(slots.map(s => s.card.id)).toEqual([1000, 1004])
		expect(slots[0].picked).toBe(true)
		expect(slots[0].offset).toBe(CARD_LIFT_OFFSET)
		expect(slots[1].offset).toBe(CARD_REST_OFFSET)

		const pRest = faceUVToCubePos('work', slots[1].u, slots[1].v, CARD_REST_OFFSET)
		const pLift = faceUVToCubePos('work', slots[0].u, slots[0].v, CARD_LIFT_OFFSET)
		expect(pRest[2]).toBeCloseTo(1 + CARD_REST_OFFSET, 5)
		expect(pLift[2]).toBeCloseTo(1 + CARD_LIFT_OFFSET, 5)

		// Face UV matches pickFace ray coordinates
		const pOnFace = faceUVToCubePos('work', 0.25, 0.75, 0)
		const hit = pickFace([pOnFace[0], pOnFace[1], 5], [0, 0, -1], FACE_ORIENTATION.work)
		expect(hit?.face).toBe('work')
		expect(hit?.u).toBeCloseTo(0.25, 4)
		expect(hit?.v).toBeCloseTo(0.75, 4)
	})

	it('hitCardAtUV finds lifted card first, resting cards, and misses empty space', () => {
		const slots = layoutCardsOnFace(
			[
				{id: 1000, project: 1, column: 'backlog'},
				{id: 1001, project: 1, column: 'doing'},
			],
			FIXTURE_COLUMNS,
			1000,
			{u: 0.375, v: 0.78},
		)
		expect(hitCardAtUV(0.375, 0.78, slots)).toBe(1000)
		expect(hitCardAtUV(0.95, 0.05, slots)).toBeNull()
	})

	it('columnAtUV maps bands and buildDragWakeImpulse attracts valid drops / repels invalid drops', () => {
		expect(columnAtUV(0.1, 0.5, FIXTURE_COLUMNS)?.column).toBe('backlog')
		expect(columnAtUV(0.9, 0.5, FIXTURE_COLUMNS)?.column).toBe('done')
		expect(columnAtUV(-0.1, 0.5, FIXTURE_COLUMNS)).toBeNull()

		const card = {id: 1000, project: 1, column: 'backlog'}
		const attract = buildDragWakeImpulse({card, u: 0.6, v: 0.5, vx: 0.2, vy: 0, columns: FIXTURE_COLUMNS, nowMs: 500})
		expect(attract.kind).toBe('attract')
		expect(attract.timestampMs).toBe(500)

		const sameCol = buildDragWakeImpulse({card, u: 0.1, v: 0.5, vx: 0, vy: 0, columns: FIXTURE_COLUMNS, nowMs: 600})
		expect(sameCol.kind).toBe('repel')

		const offFace = buildDragWakeImpulse({card, u: -1, v: -1, vx: 0, vy: 0, columns: FIXTURE_COLUMNS, nowMs: 700})
		expect(offFace.kind).toBe('repel')
	})
})
