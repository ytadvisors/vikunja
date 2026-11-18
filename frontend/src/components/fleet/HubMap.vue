<template>
	<section
		class="card hub-map"
		aria-label="Hub and connected computers"
	>
		<header>
			<span>Your fleet</span>
			<small class="muted">{{ computers.length }} {{ computers.length === 1 ? 'computer' : 'computers' }} on the hub · {{ networkCount }} network devices watched</small>
		</header>
		<div class="hm-body">
			<div class="hm-hub">
				<span class="hm-icon">◈</span>
				<span><b>{{ hubName }}</b><small>Hub · {{ hubAddress || 'this network' }}</small></span>
				<span class="pill ok"><i />running</span>
			</div>
			<div class="hm-trunk" />
			<div class="hm-branches">
				<button
					v-for="c in computers"
					:key="c.name"
					type="button"
					:class="['hm-node', stateClass(c.state)]"
					:title="`Open ${c.name}`"
					@click="$emit('open', c.address || c.name)"
				>
					<span class="hm-icon pc">▣</span>
					<span class="hm-text"><b>{{ c.name }}</b><small>{{ c.chip || 'computer' }} · {{ c.memory_gb ?? '?' }} GB</small><small>{{ c.model || 'no local model' }}</small></span>
					<span :class="['pill', stateClass(c.state)]"><i />{{ c.state }}</span>
				</button>
				<button
					type="button"
					class="hm-node net"
					title="See the network devices"
					@click="$emit('network')"
				>
					<span class="hm-icon net">⌂</span>
					<span class="hm-text"><b>Network</b><small>{{ networkCount }} devices watched</small><small>read only</small></span>
				</button>
				<button
					type="button"
					class="hm-node open"
					title="Connect a computer to the hub"
					@click="$emit('connect')"
				>
					<span class="hm-plus">+</span>
					<span class="hm-text"><b>Connect a computer</b><small>Add another computer to the fleet</small></span>
				</button>
			</div>
		</div>
	</section>
</template>

<script setup lang="ts">
// The hub and its connections, drawn as a tree (Yomi 2026-11-18: "a visual in the device section with the hub and the
// connections. Like a computer branching. And maybe an easy way to click on an open branch to connect a new computer").
defineProps<{computers: any[], networkCount: number, hubName: string, hubAddress?: string}>()
defineEmits<{open: [id: string], network: [], connect: []}>()
const stateClass = (s: string) => (s === 'connected' ? 'ok' : s === 'paused' || s === 'waiting for approval' ? 'warn' : 'bad')
</script>

<style lang="scss" scoped>
.hub-map { margin-bottom: 16px; }
.hub-map > header { display: flex; align-items: baseline; gap: 10px; }
.hub-map > header small { font-weight: 400; font-size: 12px; }
.hm-body { padding: 20px 16px 16px; display: flex; flex-direction: column; align-items: center; }
.hm-hub { display: flex; align-items: center; gap: 10px; padding: 10px 14px; border: 1px solid var(--fx-line, #dad9de); border-radius: 8px; background: #fff; box-shadow: 0 1px 2px rgba(43, 34, 51, .06); }
.hm-hub b, .hm-text b { display: block; font-size: 14px; font-weight: 600; color: var(--text-strong); }
.hm-hub small, .hm-text small { display: block; font-size: 12px; color: var(--text-light); }
.hm-icon { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 8px; background: #fde9dd; color: #e16b16; font-size: 16px; flex: none; }
.hm-icon.pc { background: #dbeddb; color: #0f7b6c; }
.hm-icon.net { background: #d3e5ef; color: #2383e2; }
.hm-trunk { width: 2px; height: 20px; background: var(--fx-line, #dad9de); }
.hm-branches { position: relative; display: flex; flex-wrap: wrap; justify-content: center; gap: 16px; padding-top: 20px; width: 100%; }
.hm-branches::before { content: ''; position: absolute; top: 0; left: 12%; right: 12%; height: 2px; background: var(--fx-line, #dad9de); }
.hm-node { position: relative; display: flex; align-items: center; gap: 10px; min-width: 230px; max-width: 280px; padding: 10px 12px; border: 1px solid var(--fx-line, #dad9de); border-radius: 8px; background: #fff; text-align: left; font: inherit; cursor: pointer; }
.hm-node::before { content: ''; position: absolute; top: -21px; left: 50%; width: 2px; height: 20px; background: var(--fx-line, #dad9de); }
.hm-node:hover { border-color: #2383e2; box-shadow: 0 0 0 3px rgba(35, 131, 226, .12); }
.hm-node.ok::before { background: #58cd6f; }
.hm-node.warn { border-style: dashed; }
.hm-node.warn::before { background: none; border-left: 2px dashed #ffce00; width: 0; }
.hm-node.bad::before { background: none; border-left: 2px dashed #e5484d; width: 0; }
.hm-node.net::before { background: none; border-left: 2px dotted #8fb9ec; width: 0; }
.hm-node.open { border: 1.5px dashed #9cc3f0; background: #f7fbff; }
.hm-node.open::before { background: none; border-left: 2px dashed #9cc3f0; width: 0; }
.hm-node.open b { color: #2383e2; }
.hm-plus { display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; border: 1.5px dashed #2383e2; color: #2383e2; font-size: 20px; flex: none; }
.hm-text { flex: 1; min-width: 0; }
.hm-text small { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
