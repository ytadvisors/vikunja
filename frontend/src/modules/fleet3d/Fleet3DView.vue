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
		<p
			class="fleet3d-hint"
			role="status"
		>
			{{ statusText }}
		</p>
	</div>
</template>

<script setup lang="ts">
// Fleet HQ 3D view (#1873, P1). Mounted only through jerome-gemini's lazy toggle gate (3D off by default).
// P1 is read-only: synthetic fixtures, local undoable moves, no board writes.
import {computed, onBeforeUnmount, onMounted, ref} from 'vue'
import type {DegradeReason, FaceDef, FaceId, Fleet3DEvent} from './bridge'
import {DEFAULT_FACES} from './bridge'
import {back, createDepth, current, setFace} from './depth'
import {createBoard, undo} from './dragDrop'
import {fixtureCards, fixtureFlow} from './fixtures'
import {createCubeFlowBridge} from './flowField'
import {createFlowLayer} from './flowLayer'
import {createRuntimeGuards} from './guards'
import type {RuntimeGuardController} from './guards'
import {keyToEvent} from './keyboard'
import {createCubeScene} from './scene'
import type {CubeScene} from './scene'

const props = withDefaults(defineProps<{faces?: readonly FaceDef[]}>(), {faces: () => DEFAULT_FACES})
const emit = defineEmits<{
	(e: 'navigate', route: string): void
	(e: 'exit', reason: DegradeReason): void
}>()

const root = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const focused = ref<FaceId>('work')
const depth = ref(createDepth())
const board = ref(createBoard(fixtureCards()))
const faces = computed(() => props.faces)

const statusText = computed(() => {
	const label = faces.value.find(f => f.id === focused.value)?.label ?? ''
	const level = current(depth.value).kind === 'top' ? 'Fleet HQ' : 'Project'
	return `${level}: ${label}. Keys 1 to 5, arrows, Enter to open, Esc to go back.`
})

let scene: CubeScene | null = null
let guards: RuntimeGuardController | null = null
let resizeObs: ResizeObserver | null = null

const bridge = createCubeFlowBridge({
	initialFace: 'work',
	initialTier: 'full',
	onRequestFrame: () => scene?.requestFrame(),
	onDegrade: (tier, reason) => {
		if (tier === 'flat') emit('exit', reason)
	},
})
bridge.setColumns(fixtureFlow())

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
			const next = back(depth.value)
			if (next === depth.value) emit('exit', 'user-off')
			else depth.value = next
			break
		}
		case 'undo':
			board.value = undo(board.value)
			break
	}
	guards?.markActivity()
}

function focusFace(face: FaceId) {
	handle({type: 'face-focus', face})
}

function enterFace(face: FaceId) {
	const f = faces.value.find(x => x.id === face)
	if (f && f.enabled) handle({type: 'face-enter', face, route: f.route})
}

function onKey(ev: KeyboardEvent) {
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
	try {
		scene = createCubeScene({
			canvas: c,
			faces: faces.value,
			onEvent: handle,
			onFrame: ms => guards?.recordFrame(ms),
			// Drive the flow field clock and keep drawing while the guards allow it (idle pause, hidden, reduced motion).
			onTick: now => {
				bridge.setTimeMs(now)
				return guards?.shouldRenderFrame(now, bridge.snapshot().impulses.length > 0) ?? false
			},
		})
		scene.addLayer(s => createFlowLayer(s, bridge))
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
.fleet3d-hint {
	position: absolute;
	inset-block-end: .5rem;
	inset-inline-start: .5rem;
	margin: 0;
	font-size: .85rem;
}
</style>
