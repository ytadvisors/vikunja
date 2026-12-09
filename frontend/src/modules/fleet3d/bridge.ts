// Fleet HQ 3D navigation, shared bridge (#1873). jerome-claude owns the cube; jerome-gemini builds
// click points, drag and drop and the flow field against these types. P1 is read-only.

export type FaceId = 'work' | 'fleet' | 'projects' | 'devices' | 'models' | 'missions'

export interface FaceDef {
	id: FaceId
	label: string
	// The real 2D Fleet HQ page the face flattens into. A face without a page is disabled, never faked.
	route: string
	enabled: boolean
}

// Route check 20258 (fleet 3fe85eca): Missions has no list route yet, so it starts disabled.
export const DEFAULT_FACES: readonly FaceDef[] = [
	{id: 'work', label: 'Work', route: '/my-tasks', enabled: true},
	{id: 'fleet', label: 'Fleet', route: '/fleet/live', enabled: true},
	{id: 'projects', label: 'Projects', route: '/projects', enabled: true},
	{id: 'devices', label: 'Devices', route: '/fleet/devices', enabled: true},
	{id: 'models', label: 'Models', route: '/fleet/models', enabled: true},
	{id: 'missions', label: 'Missions', route: '/fleet/overview', enabled: false},
]

// Sanitized snapshot card for the P1 spike: ids, columns and counts only, no titles or customer data.
export interface SnapshotCard {
	id: number
	project: number
	column: string
}

export type Fleet3DEvent =
	| {type: 'face-focus', face: FaceId}
	| {type: 'face-enter', face: FaceId, route: string}
	| {type: 'back'}
	| {type: 'card-pick', card: number}
	| {type: 'card-drop', card: number, column: string}
	| {type: 'undo'}

// Every 3D action maps to an existing 2D action with the same permissions and gates.
// In P1, move is local-only (simulated, undoable); no board writes.
export interface Fleet3DActions {
	open(route: string): void
	move(card: number, column: string): void
	undo(): void
}
