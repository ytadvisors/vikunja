// 100% synthetic fixtures for the P1 spike (#1873, plan v1 20262). No board data, no titles, no customer data.
import type {FlowColumnMetric, SnapshotCard} from './bridge'
import {MAX_FLOW_COLUMNS} from './bridge'

export const FIXTURE_COLUMNS: readonly string[] = ['backlog', 'doing', 'review', 'done']

// Deterministic so screenshots and tests repeat.
export function fixtureCards(count = 24, projects = 3): SnapshotCard[] {
	const cards: SnapshotCard[] = []
	for (let i = 0; i < count; i++) {
		cards.push({id: 1000 + i, project: 1 + (i % projects), column: FIXTURE_COLUMNS[(i * 7) % FIXTURE_COLUMNS.length]})
	}
	return cards
}

export function fixtureFlow(cards: readonly SnapshotCard[] = fixtureCards()): FlowColumnMetric[] {
	const cols = FIXTURE_COLUMNS.slice(0, MAX_FLOW_COLUMNS)
	const max = Math.max(1, ...cols.map(c => cards.filter(k => k.column === c).length))
	return cols.map((c, i) => {
		const n = cards.filter(k => k.column === c).length
		return {
			columnId: c,
			xNorm: cols.length === 1 ? 0.5 : i / (cols.length - 1),
			throughput: n / max,
			stalledRatio: c === 'review' ? 0.5 : 0,
		}
	})
}
