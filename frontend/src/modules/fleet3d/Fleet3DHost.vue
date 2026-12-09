<template>
	<div class="fleet3d-host">
		<Fleet3DToggle
			:storage="storage"
			:reduced-motion="effectiveReducedMotion"
			:context-lost="contextLost"
			:degraded-tier="degradedTier"
			:lazy-loader="load3DView"
			@update:tier="onTierUpdate"
			@loaded="onViewLoaded"
		/>
		<component
			:is="loadedView"
			v-if="activeTier !== 'flat' && loadedView"
			@navigate="onNavigate"
			@exit="onExit3D"
		/>
		<slot v-else />
	</div>
</template>

<script setup lang="ts">
// Opt-in 3D/2D host wrapper (#1710 / #1873). Renders 2D slot first with zero three.js import;
// dynamic import('./Fleet3DView.vue') fires strictly after the user enables 3D and guards pass.
import {computed, ref, shallowRef, type Component} from 'vue'
import type {DegradeReason, RenderTier} from './bridge'
import Fleet3DToggle from './Fleet3DToggle.vue'
import type {StorageLike} from './toggle'

const props = withDefaults(defineProps<{
	storage?: StorageLike | null
	reducedMotion?: boolean
	loadView?: () => Promise<{default: Component} | Component>
}>(), {
	storage: undefined,
	reducedMotion: undefined,
	loadView: undefined,
})

const emit = defineEmits<{
	(e: 'navigate', route: string): void
	(e: 'exit', reason: DegradeReason): void
}>()

const activeTier = ref<RenderTier>('flat')
const contextLost = ref(false)
const degradedTier = ref<RenderTier | undefined>(undefined)
const loadedView = shallowRef<Component | null>(null)

const effectiveReducedMotion = computed(() => {
	if (props.reducedMotion !== undefined) return props.reducedMotion
	if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
		return window.matchMedia('(prefers-reduced-motion: reduce)').matches
	}
	return false
})

async function load3DView(): Promise<Component> {
	const raw = props.loadView ? await props.loadView() : await import('./Fleet3DView.vue')
	return (raw && typeof raw === 'object' && 'default' in raw ? raw.default : raw) as Component
}

function onNavigate(route: string): void {
	emit('navigate', route)
}

function onTierUpdate(tier: RenderTier): void {
	activeTier.value = tier
}

function onViewLoaded(mod: unknown): void {
	loadedView.value = mod as Component
}

function onExit3D(reason: DegradeReason): void {
	if (reason === 'context-lost') contextLost.value = true
	else if (reason === 'slow-frame') degradedTier.value = 'flat'
	activeTier.value = 'flat'
	emit('exit', reason)
}
</script>
