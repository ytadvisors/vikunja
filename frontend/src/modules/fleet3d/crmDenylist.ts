// CRM / sensitive project denylist and P1 synthetic-only guard (#1873).
// Projects #64, #76, #77 carry CRM/outreach PII and must never enter the 3D/flow pipeline.

import type {SnapshotCard} from './bridge'

export const BLOCKED_PROJECT_IDS: readonly number[] = [64, 76, 77]
const BLOCKED_SET = new Set<number>(BLOCKED_PROJECT_IDS)

export function isBlockedProjectId(projectId: number): boolean {
	if (!Number.isInteger(projectId) || projectId <= 0) return true
	return BLOCKED_SET.has(projectId)
}

export function assertAllowedProjectId(projectId: number): void {
	if (isBlockedProjectId(projectId)) {
		throw new Error(`Project #${String(projectId)} is blocked by the Fleet HQ 3D CRM/PII denylist`)
	}
}

export interface FilterCardsResult<T> {
	allowed: T[]
	blockedCount: number
}

export function filterAllowedCards<T extends {project: number}>(cards: readonly T[]): FilterCardsResult<T> {
	const allowed: T[] = []
	let blockedCount = 0
	for (const card of cards) {
		if (isBlockedProjectId(card.project)) {
			blockedCount += 1
		} else {
			allowed.push(card)
		}
	}
	return {allowed, blockedCount}
}

// Strips any extra fields (titles, emails, notes, contacts) so only {id, project, column} cross into 3D.
export function sanitizeSnapshotCard(raw: Record<string, unknown>): SnapshotCard | null {
	const id = typeof raw.id === 'number' ? raw.id : NaN
	const project = typeof raw.project === 'number' ? raw.project : NaN
	const column = typeof raw.column === 'string' ? raw.column.trim() : ''
	if (!Number.isInteger(id) || id <= 0) return null
	if (isBlockedProjectId(project)) return null
	if (!column) return null
	return {id, project, column}
}

// Strategy lock #20262 item 3: P1 spike uses 100% synthetic fixtures; live board data starts in P2.
export function isDataSourceAllowed(source: 'synthetic' | 'live', phase: 'P1' | 'P2'): boolean {
	if (phase === 'P1') return source === 'synthetic'
	return true
}
