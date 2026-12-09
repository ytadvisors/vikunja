// 3D drag and drop state (#1873). Pure state, no rendering. P1 is local-only: moves are simulated
// and undoable; no board writes. In P2, move() calls the existing 2D action with its own permission checks.
import type {SnapshotCard} from './bridge'

export interface Move {
	card: number
	from: string
	to: string
}

export interface BoardState {
	cards: SnapshotCard[]
	undo: Move[]
	picked: number | null
}

export function createBoard(cards: readonly SnapshotCard[]): BoardState {
	return {cards: cards.map(c => ({...c})), undo: [], picked: null}
}

export function pick(s: BoardState, card: number): BoardState {
	return s.cards.some(c => c.id === card) ? {...s, picked: card} : s
}

export function cancel(s: BoardState): BoardState {
	return {...s, picked: null}
}

// Drops the picked card on a column. Unknown columns and same-column drops are no-ops (nothing to undo).
export function drop(s: BoardState, column: string, columns: readonly string[]): BoardState {
	if (s.picked === null || !columns.includes(column)) return {...s, picked: null}
	const card = s.cards.find(c => c.id === s.picked)
	if (!card || card.column === column) return {...s, picked: null}
	const move: Move = {card: card.id, from: card.column, to: column}
	return {
		cards: s.cards.map(c => (c.id === card.id ? {...c, column} : c)),
		undo: [...s.undo, move],
		picked: null,
	}
}

export function undo(s: BoardState): BoardState {
	const last = s.undo[s.undo.length - 1]
	if (!last) return s
	return {
		cards: s.cards.map(c => (c.id === last.card ? {...c, column: last.from} : c)),
		undo: s.undo.slice(0, -1),
		picked: null,
	}
}
