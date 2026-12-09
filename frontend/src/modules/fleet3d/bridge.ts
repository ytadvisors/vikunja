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

// CubeFlowBridge (#1873, fields from jerome-gemini 20273). The flow field is a visual hint only:
// whether a drop is valid is decided by the existing API rules, never by the field.
export type RenderTier = 'full' | 'cube-only' | 'flat'

export type DegradeReason = 'none' | 'user-off' | 'reduced-motion' | 'context-lost' | 'slow-frame' | 'hidden'

// Normalized 0..1; at most MAX_FLOW_COLUMNS per face.
export interface FlowColumnMetric {
	columnId: string
	xNorm: number
	throughput: number
	stalledRatio: number
}

// Face UV 0..1; the shader keeps at most MAX_DRAG_IMPULSES with exponential decay.
export interface DragWakeImpulse {
	x: number
	y: number
	vx: number
	vy: number
	kind: 'attract' | 'repel'
	strength: number
	timestampMs: number
}

export const MAX_FLOW_COLUMNS = 8
export const MAX_DRAG_IMPULSES = 8

export interface FlowUniformSnapshot {
	activeFace: FaceId
	tier: RenderTier
	columns: readonly FlowColumnMetric[]
	impulses: readonly DragWakeImpulse[]
	timeMs: number
}

// Cube (jerome-claude) <-> flow field and guards (jerome-gemini).
export interface CubeFlowBridge {
	// Cube -> flow: current uniforms, called only when a frame is rendered (render on demand).
	snapshot(): FlowUniformSnapshot
	// Cube -> flow: a drag adds a wake impulse.
	pushImpulse(impulse: DragWakeImpulse): void
	// Guards -> cube: drop to a lower tier; 'flat' hands over to the 2D page.
	degrade(tier: RenderTier, reason: DegradeReason): void
	// Guards -> cube: ask for one frame (render on demand).
	requestFrame(): void
}
