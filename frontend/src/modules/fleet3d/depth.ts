// Esc depth stack (#1873, plan v1: two levels, top cube -> project cube; Esc always goes back).
import type {FaceId} from './bridge'

export type Level =
	| {kind: 'top', face: FaceId}
	| {kind: 'project', project: number, face: FaceId}

export const MAX_DEPTH = 2

export interface DepthStack {
	readonly levels: readonly Level[]
}

export function createDepth(face: FaceId = 'work'): DepthStack {
	return {levels: [{kind: 'top', face}]}
}

export function current(s: DepthStack): Level {
	return s.levels[s.levels.length - 1]
}

// Enter a project cube from the top level. Deeper than MAX_DEPTH is refused (no-op).
export function enterProject(s: DepthStack, project: number, face: FaceId = 'work'): DepthStack {
	if (s.levels.length >= MAX_DEPTH) return s
	return {levels: [...s.levels, {kind: 'project', project, face}]}
}

// Remember which face is in front at the current level, so Back returns to it.
export function setFace(s: DepthStack, face: FaceId): DepthStack {
	const top = current(s)
	if (top.face === face) return s
	return {levels: [...s.levels.slice(0, -1), {...top, face}]}
}

// Esc: one level up. At the top level, returns the same stack; the caller then leaves 3D for 2D.
export function back(s: DepthStack): DepthStack {
	return s.levels.length > 1 ? {levels: s.levels.slice(0, -1)} : s
}
