import {describe, expect, it} from 'vitest'
import {createBoard, drop, pick, undo} from './dragDrop'
import {FIXTURE_COLUMNS, fixtureCards, fixtureFlow} from './fixtures'

describe('fixtures', () => {
	it('are synthetic, bounded and title-free', () => {
		const c = fixtureCards()
		const f = fixtureFlow(c)
		expect(c).toHaveLength(24)
		expect(c.every(k => !('title' in k))).toBe(true)
		expect(f).toHaveLength(4)
		for (const x of f) {
			expect(x.xNorm).toBeGreaterThanOrEqual(0)
			expect(x.xNorm).toBeLessThanOrEqual(1)
			expect(x.throughput).toBeGreaterThanOrEqual(0)
			expect(x.throughput).toBeLessThanOrEqual(1)
		}
	})
})

describe('dragDrop', () => {
	const cols = FIXTURE_COLUMNS
	it('moves, ignores bad drops, and undoes', () => {
		let s = createBoard(fixtureCards())
		const id = s.cards[0].id
		const orig = s.cards[0].column
		const to = cols.find(c => c !== orig)!
		s = drop(pick(s, id), to, cols)
		expect(s.cards[0].column).toBe(to)
		expect(s.undo).toHaveLength(1)
		s = drop(pick(s, id), 'nope', cols)
		expect(s.undo).toHaveLength(1)
		expect(s.picked).toBeNull()
		s = drop(pick(s, id), to, cols)
		expect(s.undo).toHaveLength(1)
		s = undo(s)
		expect(s.cards[0].column).toBe(orig)
		expect(s.undo).toHaveLength(0)
		expect(undo(s)).toBe(s)
	})
	it('does not mutate the input cards', () => {
		const cards = fixtureCards()
		const before = JSON.stringify(cards)
		drop(pick(createBoard(cards), cards[0].id), 'done', cols)
		expect(JSON.stringify(cards)).toBe(before)
	})
})
