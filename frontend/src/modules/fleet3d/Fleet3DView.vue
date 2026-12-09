<template>
	<div
		ref="root"
		class="fleet3d-view"
		tabindex="0"
		@keydown="onKey"
	>
		<canvas
			ref="canvas"
			class="fleet3d-canvas"
			aria-hidden="true"
		/>
		<!-- The flat list is the accessibility tree; the canvas is decoration. -->
		<nav
			class="fleet3d-faces"
			aria-label="Fleet HQ sections"
		>
			<button
				v-for="(f, i) in faces"
				:key="f.id"
				type="button"
				:disabled="!f.enabled"
				:aria-current="f.id === focused ? 'true' : undefined"
				@click="focusFace(f.id)"
				@dblclick="enterFace(f.id)"
			>
				{{ i + 1 }}. {{ f.label }}<span v-if="!f.enabled"> (unavailable)</span>
			</button>
		</nav>
		<section
			class="fleet3d-cards"
			aria-label="Synthetic cards (keyboard and click controls)"
		>
			<header class="fleet3d-cards-head">
				<span>Synthetic cards</span>
				<button
					type="button"
					class="fleet3d-undo-btn"
					:disabled="board.undo.length === 0"
					@click="triggerUndo"
				>
					Undo ({{ board.undo.length }})
				</button>
				<button
					v-if="board.picked !== null"
					type="button"
					class="fleet3d-cancel-btn"
					@click="triggerCancelPick"
				>
					Cancel pick (#{{ board.picked }})
				</button>
			</header>
			<ul class="fleet3d-card-list">
				<li
					v-for="card in board.cards"
					:key="card.id"
					:data-card-id="card.id"
					class="fleet3d-card-row"
				>
					<span class="fleet3d-card-label">
						#{{ card.id }} · {{ card.column }}<span v-if="board.picked === card.id"> (picked)</span>
					</span>
					<span class="fleet3d-card-actions">
						<button
							type="button"
							class="fleet3d-pick-btn"
							:aria-pressed="board.picked === card.id"
							@click="togglePickCard(card.id)"
						>
							{{ board.picked === card.id ? 'Picked' : 'Pick' }}
						</button>
						<button
							v-for="col in columns"
							:key="col"
							type="button"
							class="fleet3d-move-btn"
							:disabled="col === card.column"
							:aria-label="'Move card #' + card.id + ' to ' + col"
							@click="moveCardToColumn(card.id, col)"
						>
							{{ col }}
						</button>
					</span>
				</li>
			</ul>
		</section>
		<p
			class="fleet3d-hint"
			role="status"
		>
			{{ statusText }}
		</p>
	</div>
</template>

<script setup lang="ts">
// Fleet HQ 3D view (#1873 / #1902, P1). Mounted only through the lazy toggle gate (3D off by default).
// P1 is read-only: synthetic fixtures filtered by CRM denylist, local undoable moves, no board writes.
import {computed, onBeforeUnmount, onMounted, ref} from 'vue'
import type {DegradeReason, FaceDef, FaceId, Fleet3DEvent} from './bridge'
import {DEFAULT_FACES} from './bridge'
import {createCardLayer} from './cardLayer'
import {buildDragWakeImpulse, columnAtUV, hitCardAtUV, layoutCardsOnFace} from './cardLayout'
import {filterAllowedCards} from './crmDenylist'
import {back, createDepth, current, setFace} from './depth'
import {cancel, createBoard, drop, pick, undo} from './dragDrop'
import {FIXTURE_COLUMNS, fixtureCards, fixtureFlow} from './fixtures'
import {createCubeFlowBridge, type ManagedCubeFlowBridge} from './flowField'
import {createFlowLayer} from './flowLayer'
import {createRuntimeGuards, type RuntimeGuardController} from './guards'
import {keyToEvent} from './keyboard'
import {createCubeScene, type CubeScene} from './scene'

const props = withDefaults(defineProps<{
	faces?: readonly FaceDef[]
	sceneFactory?: typeof createCubeScene
	flowBridge?: ManagedCubeFlowBridge
}>(), {
	faces: () => DEFAULT_FACES,
	sceneFactory: undefined,
	flowBridge: undefined,
})
const emit = defineEmits<{
	(e: 'navigate', route: string): void
	(e: 'exit', reason: DegradeReason): void
}>()

const columns = FIXTURE_COLUMNS
const root = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const focused = ref<FaceId>('work')
const depth = ref(createDepth())
const board = ref(createBoard(filterAllowedCards(fixtureCards()).allowed))
const dragUV = ref<{u: number, v: number} | null>(null)
const hoverColumn = ref<string | null>(null)
const actionNote = ref('')
const faces = computed(() => props.faces)

const statusText = computed(() => {
	const label = faces.value.find(f => f.id === focused.value)?.label ?? ''
	const level = current(depth.value).kind === 'top' ? 'Fleet HQ' : 'Project'
	const base = `${level}: ${label}. Keys 1 to 5, arrows, Enter to open, Esc to go back, Ctrl or Cmd+Z to undo.`
	return actionNote.value ? `${actionNote.value} ${base}` : base
})

let scene: CubeScene | null = null
let guards: RuntimeGuardController | null = null
let resizeObs: ResizeObserver | null = null

const bridge: ManagedCubeFlowBridge = props.flowBridge ?? createCubeFlowBridge({
	initialFace: 'work',
	initialTier: 'full',
	onRequestFrame: () => scene?.requestFrame(),
	onDegrade: (tier, reason) => {
		if (tier === 'flat') emit('exit', reason)
	},
})
bridge.setColumns(fixtureFlow(board.value.cards))

function syncFlowFromBoard(nowMs: number, wakeCol?: string): void {
	bridge.setColumns(fixtureFlow(board.value.cards))
	if (wakeCol) {
		const idx = columns.indexOf(wakeCol)
		if (idx >= 0) {
			const x = columns.length === 1 ? 0.5 : idx / (columns.length - 1)
			bridge.setTimeMs(nowMs)
			bridge.pushImpulse({x, y: 0.5, vx: 0, vy: 0, kind: 'attract', strength: 0.85, timestampMs: nowMs})
		}
	}
	guards?.markActivity(nowMs)
	scene?.requestFrame()
}

function performCardDrop(targetColumn: string, nowMs: number): void {
	const pickedId = board.value.picked
	const before = pickedId !== null ? board.value.cards.find(c => c.id === pickedId) : undefined
	const prevUndo = board.value.undo.length
	board.value = drop(board.value, targetColumn, columns)
	dragUV.value = null
	hoverColumn.value = null
	if (before && board.value.undo.length > prevUndo) {
		actionNote.value = `Moved card #${before.id} from ${before.column} to ${targetColumn}.`
		syncFlowFromBoard(nowMs, targetColumn)
	} else {
		actionNote.value = before ? `Card #${before.id} stays in ${before.column}.` : ''
		guards?.markActivity(nowMs)
		scene?.requestFrame()
	}
}

function togglePickCard(cardId: number): void {
	const nowMs = performance.now()
	dragUV.value = null
	hoverColumn.value = null
	if (board.value.picked === cardId) {
		board.value = cancel(board.value)
		actionNote.value = `Cancelled pick for card #${cardId}.`
	} else {
		board.value = pick(board.value, cardId)
		actionNote.value = `Picked card #${cardId}. Choose a column or press Esc to cancel.`
	}
	guards?.markActivity(nowMs)
	scene?.requestFrame()
}

function moveCardToColumn(cardId: number, targetColumn: string): void {
	const nowMs = performance.now()
	board.value = pick(board.value, cardId)
	performCardDrop(targetColumn, nowMs)
}

function triggerCancelPick(): void {
	if (board.value.picked === null) return
	const id = board.value.picked
	board.value = cancel(board.value)
	dragUV.value = null
	hoverColumn.value = null
	actionNote.value = `Cancelled pick for card #${id}.`
	guards?.markActivity(performance.now())
	scene?.requestFrame()
}

function triggerUndo(): void {
	const last = board.value.undo[board.value.undo.length - 1]
	if (!last) return
	const nowMs = performance.now()
	board.value = undo(board.value)
	dragUV.value = null
	hoverColumn.value = null
	actionNote.value = `Undid move: card #${last.card} returned to ${last.from}.`
	syncFlowFromBoard(nowMs, last.from)
}

function handle(e: Fleet3DEvent) {
	switch (e.type) {
		case 'face-focus':
			focused.value = e.face
			depth.value = setFace(depth.value, e.face)
			bridge.setActiveFace(e.face)
			if (scene && scene.focused !== e.face) scene.focus(e.face)
			break
		case 'face-enter':
			emit('navigate', e.route)
			break
		case 'back': {
			if (board.value.picked !== null) {
				triggerCancelPick()
				return
			}
			const next = back(depth.value)
			if (next === depth.value) emit('exit', 'user-off')
			else depth.value = next
			break
		}
		case 'card-pick':
			board.value = pick(board.value, e.card)
			actionNote.value = `Picked card #${e.card}.`
			break
		case 'card-drop':
			board.value = pick(board.value, e.card)
			performCardDrop(e.column, performance.now())
			return
		case 'undo':
			triggerUndo()
			return
	}
	guards?.markActivity(performance.now())
}

function focusFace(face: FaceId) {
	handle({type: 'face-focus', face})
}

function enterFace(face: FaceId) {
	const f = faces.value.find(x => x.id === face)
	if (f && f.enabled) handle({type: 'face-enter', face, route: f.route})
}

function onKey(ev: KeyboardEvent) {
	if (ev.key === 'Enter' && ev.target instanceof HTMLElement && ev.target.closest('button, select, input')) {
		return
	}
	const e = keyToEvent(ev, focused.value, faces.value)
	if (!e) return
	ev.preventDefault()
	handle(e)
}

onMounted(() => {
	const c = canvas.value
	if (!c) return
	guards = createRuntimeGuards(bridge, {now: () => performance.now()})
	if (guards.isReducedMotion()) return // the guard has already degraded to flat and emitted exit
	const makeScene = props.sceneFactory ?? createCubeScene
	try {
		scene = makeScene({
			canvas: c,
			faces: faces.value,
			onEvent: handle,
			onFrame: ms => guards?.recordFrame(ms),
			onTick: now => {
				bridge.setTimeMs(now)
				return guards?.shouldRenderFrame(now, bridge.snapshot().impulses.length > 0) ?? false
			},
			pickCardAt: (_face, u, v) => {
				const slots = layoutCardsOnFace(board.value.cards, columns, board.value.picked, dragUV.value)
				const hitId = hitCardAtUV(u, v, slots)
				if (hitId === null) return null
				board.value = pick(board.value, hitId)
				dragUV.value = {u, v}
				hoverColumn.value = columnAtUV(u, v, columns)?.column ?? null
				actionNote.value = `Picked card #${hitId}.`
				guards?.markActivity(performance.now())
				return hitId
			},
			onCardDragMove: (_face, u, v, vx, vy, nowMs) => {
				if (board.value.picked === null) return
				const card = board.value.cards.find(k => k.id === board.value.picked)
				const hit = columnAtUV(u, v, columns)
				dragUV.value = hit ? {u, v} : null
				hoverColumn.value = hit?.column ?? null
				bridge.setTimeMs(nowMs)
				bridge.pushImpulse(buildDragWakeImpulse({card, u, v, vx, vy, columns, nowMs}))
				guards?.markActivity(nowMs)
			},
			onCardDragDrop: (_face, u, v, nowMs) => {
				const hit = columnAtUV(u, v, columns)
				if (!hit) {
					triggerCancelPick()
					return
				}
				performCardDrop(hit.column, nowMs)
			},
			onCardDragCancel: () => {
				triggerCancelPick()
			},
		})
		scene.addLayer(s => createFlowLayer(s, bridge))
		scene.addLayer((s, cube) => createCardLayer(s, cube, () => ({
			face: focused.value,
			cards: board.value.cards,
			columns,
			pickedId: board.value.picked,
			dragUV: dragUV.value,
			hoverColumn: hoverColumn.value,
		})))
	} catch {
		// No WebGL: fall back to the 2D page.
		bridge.degrade('flat', 'context-lost')
		return
	}
	guards.attachCanvas(c)
	resizeObs = new ResizeObserver(entries => {
		const r = entries[0]?.contentRect
		if (r) scene?.resize(r.width, r.height)
	})
	resizeObs.observe(c)
	root.value?.focus()
})

onBeforeUnmount(() => {
	resizeObs?.disconnect()
	guards?.dispose()
	scene?.dispose()
	scene = null
})
</script>

<style scoped>
.fleet3d-view {
	position: relative;
	width: 100%;
	height: 70vh;
	outline: none;
}
.fleet3d-view:focus-visible {
	outline: 2px solid var(--primary, #1973ff);
}
.fleet3d-canvas {
	width: 100%;
	height: 100%;
	display: block;
}
.fleet3d-faces {
	position: absolute;
	inset-block-start: .5rem;
	inset-inline-start: .5rem;
	display: flex;
	flex-wrap: wrap;
	gap: .25rem;
}
.fleet3d-cards {
	position: absolute;
	inset-block-start: 3rem;
	inset-inline-end: .5rem;
	max-block-size: calc(70vh - 5.5rem);
	overflow-y: auto;
	padding: .5rem;
	border: 1px solid #64748b;
	border-radius: 6px;
	background: rgba(15, 23, 42, .86);
	color: #f8fafc;
	font-size: .8rem;
}
.fleet3d-cards-head {
	display: flex;
	align-items: center;
	gap: .4rem;
	margin-block-end: .35rem;
	font-weight: 600;
}
.fleet3d-card-list {
	list-style: none;
	margin: 0;
	padding: 0;
	display: flex;
	flex-direction: column;
	gap: .25rem;
}
.fleet3d-card-row {
	display: flex;
	align-items: center;
	justify-content: space-between;
	gap: .4rem;
}
.fleet3d-card-actions {
	display: inline-flex;
	flex-wrap: wrap;
	gap: .2rem;
}
.fleet3d-hint {
	position: absolute;
	inset-block-end: .5rem;
	inset-inline-start: .5rem;
	margin: 0;
	font-size: .85rem;
}
</style>
