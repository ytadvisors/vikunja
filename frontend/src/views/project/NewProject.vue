<template>
	<CreateEdit
		v-model:loading="isSubmitting"
		:title="$t('project.create.header')"
		:primary-disabled="project.title === ''"
		@create="createProject()"
	>
		<FormField
			v-model="project.title"
			v-focus
			:label="$t('project.title')"
			:disabled="isSubmitting"
			:loading="isSubmitting"
			:placeholder="$t('project.create.titlePlaceholder')"
			type="text"
			name="projectTitle"
			:error="showError && project.title === '' ? $t('project.create.addTitleRequired') : null"
			@keyup.enter="createProject()"
			@keyup.esc="goBack()"
		/>
		<ProjectTypeSelector
			v-model="project.project_type"
			:disabled="isSubmitting"
		/>
		<FormField
			v-if="projectList.hasProjects"
			:label="$t('project.parent')"
		>
			<ProjectSearch v-model="parentProject" />
		</FormField>
		<FormField label="Team association (optional)">
			<div class="team-assoc-controls">
				<label
					for="new-project-team"
					class="is-sr-only"
				>Team</label>
				<div class="select is-fullwidth">
					<select
						id="new-project-team"
						v-model.number="selectedTeamId"
						:disabled="isSubmitting"
						data-test="new-project-team-select"
					>
						<option :value="0">No team (private to you)</option>
						<option
							v-for="team in availableTeams"
							:key="team.id"
							:value="team.id"
						>
							{{ team.name }}
						</option>
					</select>
				</div>
				<div
					v-if="selectedTeamId > 0"
					class="select is-fullwidth mbs-2"
				>
					<label
						for="new-project-team-permission"
						class="is-sr-only"
					>Team permission</label>
					<select
						id="new-project-team-permission"
						v-model.number="selectedTeamPermission"
						:disabled="isSubmitting"
						data-test="new-project-team-permission"
					>
						<option :value="PERMISSIONS.READ">Read</option>
						<option :value="PERMISSIONS.READ_WRITE">Read &amp; Write</option>
						<option :value="PERMISSIONS.ADMIN">Admin</option>
					</select>
				</div>
				<p class="help">
					Only share customer or C2C projects with authorized teams.
				</p>
			</div>
		</FormField>
		<FormField :label="$t('project.color')">
			<ColorPicker v-model="project.hex_color" />
		</FormField>
	</CreateEdit>
</template>

<script setup lang="ts">
import {ref, reactive, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRouter} from 'vue-router'

import CreateEdit from '@/components/misc/CreateEdit.vue'
import ColorPicker from '@/components/input/ColorPicker.vue'
import FormField from '@/components/input/FormField.vue'

import {useTitle} from '@/composables/useTitle'
import {useProjects} from '@/composables/useProjects'
import {useGoBack} from '@/composables/useGoBack'
import ProjectSearch from '@/components/tasks/partials/ProjectSearch.vue'
import ProjectTypeSelector from '@/components/project/ProjectTypeSelector.vue'
import {createProjectDraft, useCreateProjectMutation, type ProjectResponse} from '@/client/queries/projects'
import {normalizeSharePermission, useCreateProjectTeamShareMutation, useUpdateProjectTeamShareMutation} from '@/client/queries/projectShares'
import {useTeamsPage} from '@/composables/useTeams'
import {PERMISSIONS, type Permission} from '@/constants/permissions'

const props = defineProps<{
	parentProjectId?: number,
}>()

const {t} = useI18n({useScope: 'global'})
const router = useRouter()
const goBack = useGoBack()
const createMutation = useCreateProjectMutation()
const createTeamShare = useCreateProjectTeamShareMutation()
const updateTeamShare = useUpdateProjectTeamShareMutation()
const {teams: availableTeams} = useTeamsPage(1)

useTitle(() => t('project.create.header'))

const showError = ref(false)
const project = reactive(createProjectDraft())
const projectList = useProjects()
const parentProject = ref<ProjectResponse | null>(null)
const selectedTeamId = ref(0)
const selectedTeamPermission = ref<Permission>(PERMISSIONS.READ)
const isSubmitting = ref(false)

watch(
	() => props.parentProjectId,
	() => parentProject.value = projectList.projects[props.parentProjectId ?? 0],
	{immediate: true},
)

async function createProject() {
	if (project.title === '') {
		showError.value = true
		return
	}
	showError.value = false

	if (isSubmitting.value) {
		return
	}

	isSubmitting.value = true

	if (parentProject.value) {
		project.parent_project_id = parentProject.value.id
	}

	try {
		const created = await createMutation.mutateAsync(project)
		if (selectedTeamId.value > 0) {
			const share = await createTeamShare.mutateAsync({
				projectId: created.id,
				teamId: selectedTeamId.value,
				permission: selectedTeamPermission.value,
			})
			if (selectedTeamPermission.value !== PERMISSIONS.READ && normalizeSharePermission(share?.permission) !== selectedTeamPermission.value) {
				await updateTeamShare.mutateAsync({
					projectId: created.id,
					teamId: selectedTeamId.value,
					permission: selectedTeamPermission.value,
				})
			}
		}
		await router.push({name: 'project.index', params: {projectId: created.id}})
	} finally {
		isSubmitting.value = false
	}
}
</script>
