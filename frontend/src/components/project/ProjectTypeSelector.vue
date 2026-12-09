<template>
	<fieldset
		class="project-type-selector"
		:disabled="disabled"
	>
		<legend class="label">
			Project type
		</legend>
		<div class="type-options">
			<label
				v-for="option in PROJECT_TYPE_OPTIONS"
				:key="option.value"
				class="type-option"
				:class="{'is-selected': currentValue === option.value}"
			>
				<input
					type="radio"
					:name="inputName"
					:value="option.value"
					:checked="currentValue === option.value"
					:disabled="disabled"
					@change="onSelect(option.value)"
				>
				<span class="type-copy">
					<strong class="type-label">{{ option.label }}</strong>
					<span class="type-desc">{{ option.description }}</span>
				</span>
			</label>
		</div>
	</fieldset>
</template>

<script setup lang="ts">
import {computed} from 'vue'
import {PROJECT_TYPE_OPTIONS, normalizeProjectType, type ProjectType} from '@/constants/projectTypes'

const props = withDefaults(defineProps<{
	modelValue?: ProjectType
	disabled?: boolean
	inputName?: string
}>(), {
	modelValue: 'task',
	disabled: false,
	inputName: 'projectType',
})

const emit = defineEmits<{
	'update:modelValue': [value: ProjectType]
}>()

const currentValue = computed(() => normalizeProjectType(props.modelValue))

function onSelect(value: ProjectType) {
	emit('update:modelValue', value)
}
</script>

<style lang="scss" scoped>
.project-type-selector {
	border: 0;
	padding: 0;
	margin: 0 0 1rem;
}

.type-options {
	display: grid;
	gap: 0.5rem;
}

.type-option {
	display: flex;
	align-items: flex-start;
	gap: 0.65rem;
	padding: 0.65rem 0.75rem;
	border: 1px solid var(--grey-400);
	border-radius: 6px;
	cursor: pointer;
	background: var(--white);

	&.is-selected {
		border-color: var(--primary);
		box-shadow: 0 0 0 1px var(--primary);
	}

	&:focus-within {
		outline: 2px solid var(--primary);
		outline-offset: 2px;
	}
}

.type-copy {
	display: flex;
	flex-direction: column;
	gap: 0.15rem;
}

.type-label {
	font-weight: 600;
}

.type-desc {
	font-size: 0.85rem;
	color: var(--grey-600);
}
</style>
