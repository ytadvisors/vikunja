// Pure 3D card layout, UV hit-testing, and drag-wake impulse helpers (#1902 / #1873 PR 2).
// Zero WebGL/DOM dependencies; matches picking.ts FACE_NORMALS + TANGENTS 1-for-1.

import type {DragWakeImpulse, FaceId, SnapshotCard} from './bridge'
import {filterAllowedCards} from './crmDenylist'
import {FACE_NORMALS, type Vec3} from './cubeNav'

// Exact match to picking.ts TANGENTS so face UV (0..1) aligns with pickFace() ray hits.
export const FACE_TANGENTS: Record<FaceId, [Vec3, Vec3]> = {
	work: [[1, 0, 0], [0, 1, 0]],
	fleet: [[0, 0, -1], [0, 1, 0]],
	projects: [[-1, 0, 0], [0, 1, 0]],
	devices: [[0, 0, 1], [0, 1, 0]],
	models: [[1, 0, 0], [0, 0, -1]],
	missions: [[1, 0, 0], [0, 0, 1]],
}

export const CARD_REST_OFFSET = 0.045
export const CARD_LIFT_OFFSET = 0.22
export const MAX_CARDS_PER_COL = 6

export interface CardSlot {
	card: SnapshotCard
	colIndex: number
	u: number
	v: number
	width: number
	height: number
	picked: boolean
	offset: number
}

export interface ColumnHit {
	column: string
	index: number
	xNorm: number
}

function clamp01(n: number): number {
	if (!Number.isFinite(n)) return 0
	if (n < 0) return 0
	if (n > 1) return 1
	return n
}

// Maps face-local UV (0..1) + outward normal offset to cube-local 3D coordinates.
export function faceUVToCubePos(face: FaceId, u: number, v: number, offset: number): Vec3 {
	const n = FACE_NORMALS[face]
	const [tu, tv] = FACE_TANGENTS[face]
	const a = clamp01(u) * 2 - 1
	const b = clamp01(v) * 2 - 1
	const r = 1 + offset
	return [
		n[0] * r + tu[0] * a + tv[0] * b,
		n[1] * r + tu[1] * a + tv[1] * b,
		n[2] * r + tu[2] * a + tv[2] * b,
	]
}

export function layoutCardsOnFace(
	cards: readonly SnapshotCard[],
	columns: readonly string[],
	pickedId: number | null,
	dragUV?: {u: number, v: number} | null,
): CardSlot[] {
	if (columns.length === 0) return []
	const {allowed} = filterAllowedCards(cards)
	const colWidth = 1 / columns.length
	const cardW = Math.max(0.08, colWidth - 0.04)
	const cardH = 0.095
	const perColCounts = new Map<number, number>()
	const slots: CardSlot[] = []

	for (const card of allowed) {
		const colIndex = columns.indexOf(card.column)
		if (colIndex < 0) continue
		const row = perColCounts.get(colIndex) ?? 0
		if (row >= MAX_CARDS_PER_COL) continue
		perColCounts.set(colIndex, row + 1)

		const picked = card.id === pickedId
		const baseU = (colIndex + 0.5) * colWidth
		const baseV = 0.78 - row * 0.125
		const u = picked && dragUV ? clamp01(dragUV.u) : baseU
		const v = picked && dragUV ? clamp01(dragUV.v) : baseV
		slots.push({
			card,
			colIndex,
			u,
			v,
			width: cardW,
			height: cardH,
			picked,
			offset: picked ? CARD_LIFT_OFFSET : CARD_REST_OFFSET,
		})
	}
	return slots
}

export function hitCardAtUV(u: number, v: number, slots: readonly CardSlot[]): number | null {
	if (!Number.isFinite(u) || !Number.isFinite(v)) return null
	// Check picked (lifted) card first, then resting slots.
	for (const s of slots) {
		if (s.picked && Math.abs(u - s.u) <= s.width / 2 && Math.abs(v - s.v) <= s.height / 2) {
			return s.card.id
		}
	}
	for (const s of slots) {
		if (!s.picked && Math.abs(u - s.u) <= s.width / 2 && Math.abs(v - s.v) <= s.height / 2) {
			return s.card.id
		}
	}
	return null
}

export function columnAtUV(u: number, v: number, columns: readonly string[]): ColumnHit | null {
	if (columns.length === 0) return null
	if (!Number.isFinite(u) || !Number.isFinite(v) || u < 0 || u > 1 || v < 0 || v > 1) return null
	const idx = Math.min(columns.length - 1, Math.floor(u * columns.length))
	const xNorm = columns.length === 1 ? 0.5 : idx / (columns.length - 1)
	return {column: columns[idx], index: idx, xNorm}
}

// Same validity rule as dragDrop.ts drop(): visual hint only; drop() enforces state.
export function canDropCard(
	card: SnapshotCard | undefined,
	targetColumn: string | null,
	columns: readonly string[],
): boolean {
	if (!card || !targetColumn) return false
	return columns.includes(targetColumn) && card.column !== targetColumn
}

export interface DragWakeInput {
	card: SnapshotCard | undefined
	u: number
	v: number
	vx: number
	vy: number
	columns: readonly string[]
	nowMs: number
}

export function buildDragWakeImpulse(input: DragWakeInput): DragWakeImpulse {
	const target = columnAtUV(input.u, input.v, input.columns)
	const valid = canDropCard(input.card, target?.column ?? null, input.columns)
	const vx = Number.isFinite(input.vx) ? input.vx : 0
	const vy = Number.isFinite(input.vy) ? input.vy : 0
	if (valid && target) {
		return {
			x: target.xNorm,
			y: clamp01(input.v),
			vx,
			vy,
			kind: 'attract',
			strength: 0.85,
			timestampMs: input.nowMs,
		}
	}
	return {
		x: clamp01(input.u),
		y: clamp01(input.v),
		vx,
		vy,
		kind: 'repel',
		strength: 0.75,
		timestampMs: input.nowMs,
	}
}
