<template>
	<div class="fleet3d-toggle">
		<button
			type="button"
			class="fleet3d-toggle-btn"
			:aria-pressed="is3DActive"
			:disabled="reducedMotion"
			@click="onToggle"
		>
			{{ is3DActive ? '3D view: On' : '3D view: Off' }}
		</button>
		<span
			class="fleet3d-status"
			role="status"
		>{{ resolved.statusText }}</span>
		<details
			v-if="is3DActive && showLegend"
			class="fleet3d-legend"
		>
			<summary>Flow field legend</summary>
			<ul>
				<li
					v-for="item in FLOW_LEGEND_ITEMS"
					:key="item.id"
				>
					<strong>{{ item.label }}:</strong> {{ item.description }}
				</li>
			</ul>
		</details>
	</div>
</template>

<script setup lang="ts">
import {computed, ref, watch} from 'vue'
import type {DegradeReason, RenderTier} from './bridge'
import {FLOW_LEGEND_ITEMS} from './flowShader'
import {
	createLazyFleet3DLoader,
	readFleet3DPreference,
	resolveEffectiveRenderTier,
	writeFleet3DPreference,
	type StorageLike,
} from './toggle'

const props = withDefaults(defineProps<{
	reducedMotion?: boolean
	contextLost?: boolean
	degradedTier?: RenderTier
	showLegend?: boolean
	storage?: StorageLike | null
	lazyLoader?: () => Promise<unknown>
}>(), {
	reducedMotion: false,
	contextLost: false,
	degradedTier: undefined,
	showLegend: true,
	storage: undefined,
	lazyLoader: undefined,
})

const emit = defineEmits<{
	(e: 'toggle', enabled: boolean): void
	(e: 'update:tier', tier: RenderTier, reason: DegradeReason): void
	(e: 'loaded', mod: unknown): void
}>()

const userEnabled = ref<boolean>(readFleet3DPreference(props.storage))
const gate = props.lazyLoader ? createLazyFleet3DLoader(props.lazyLoader) : null

const resolved = computed(() => resolveEffectiveRenderTier({
	userEnabled: userEnabled.value,
	reducedMotion: props.reducedMotion,
	contextLost: props.contextLost,
	degradedTier: props.degradedTier,
}))

const is3DActive = computed(() => resolved.value.tier !== 'flat')

async function syncTier(): Promise<void> {
	emit('update:tier', resolved.value.tier, resolved.value.reason)
	if (gate && resolved.value.tier !== 'flat') {
		const mod = await gate.loadIfAllowed(resolved.value.tier)
		if (mod !== null) emit('loaded', mod)
	}
}

watch(resolved, () => {
	void syncTier()
}, {immediate: true})

function onToggle(): void {
	if (props.reducedMotion) return
	const next = !userEnabled.value
	userEnabled.value = next
	writeFleet3DPreference(next, props.storage)
	emit('toggle', next)
}
</script>

<style scoped>
.fleet3d-toggle {
	display: inline-flex;
	flex-wrap: wrap;
	align-items: center;
	gap: 0.5rem;
}
.fleet3d-toggle-btn {
	padding: 0.35rem 0.7rem;
	border: 1px solid #64748b;
	border-radius: 6px;
	background: transparent;
	font-size: 0.85rem;
	cursor: pointer;
}
.fleet3d-toggle-btn:disabled {
	opacity: 0.6;
	cursor: not-allowed;
}
.fleet3d-status {
	font-size: 0.82rem;
	color: #475569;
}
.fleet3d-legend {
	font-size: 0.82rem;
}
</style>
