// Keyboard path for the 3D view (#1873): every 3D action has a key. Pure mapping, no DOM access.
import type {FaceDef, FaceId, Fleet3DEvent} from './bridge'

export interface KeyInput {
	key: string
	ctrlKey?: boolean
	metaKey?: boolean
}

function enabled(faces: readonly FaceDef[]): FaceDef[] {
	return faces.filter(f => f.enabled)
}

// Returns the event for a key, or null when the key is not ours (let the page handle it).
export function keyToEvent(k: KeyInput, focused: FaceId, faces: readonly FaceDef[]): Fleet3DEvent | null {
	if ((k.ctrlKey || k.metaKey) && k.key.toLowerCase() === 'z') return {type: 'undo'}
	if (k.ctrlKey || k.metaKey) return null
	const on = enabled(faces)
	if (/^[1-6]$/.test(k.key)) {
		const f = faces[Number(k.key) - 1]
		return f && f.enabled ? {type: 'face-focus', face: f.id} : null
	}
	if (k.key === 'ArrowLeft' || k.key === 'ArrowRight') {
		if (on.length === 0) return null
		const i = Math.max(0, on.findIndex(f => f.id === focused))
		const step = k.key === 'ArrowRight' ? 1 : -1
		return {type: 'face-focus', face: on[(i + step + on.length) % on.length].id}
	}
	if (k.key === 'Enter') {
		const f = on.find(x => x.id === focused)
		return f ? {type: 'face-enter', face: f.id, route: f.route} : null
	}
	if (k.key === 'Escape') return {type: 'back'}
	return null
}
