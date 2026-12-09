<template>
	<Card
		class="is-fullwidth has-overflow team-shared-projects"
		title="Shared projects"
		:padding="false"
	>
		<div class="p-4 shared-projects-body">
			<p class="sub-note">
				Projects shared with {{ teamName || 'this team' }}. You can add, change permission for, or remove projects where you are an Admin.
			</p>

			<form
				class="add-project-form"
				@submit.prevent="addProject"
			>
				<div class="add-field">
					<label
						for="team-add-project"
						class="label is-small"
					>
						Add project (Admin only)
					</label>
					<div class="select is-fullwidth">
						<select
							id="team-add-project"
							v-model.number="selectedProjectId"
							:disabled="isMutating || adminAddableProjects.length === 0"
							data-test="add-project-select"
						>
							<option :value="0">
								{{ adminAddableProjects.length ? 'Select a project you administer...' : 'No unshared Admin projects available' }}
							</option>
							<option
								v-for="project in adminAddableProjects"
								:key="project.id"
								:value="project.id"
							>
								{{ project.title }} ({{ getProjectTypeOption(project.project_type).badge }})
							</option>
						</select>
					</div>
				</div>

				<div class="add-field add-perm">
					<label
						for="team-add-permission"
						class="label is-small"
					>
						Permission
					</label>
					<div class="select is-fullwidth">
						<select
							id="team-add-permission"
							v-model.number="selectedPermission"
							:disabled="isMutating || selectedProjectId === 0"
							data-test="add-permission-select"
						>
							<option :value="PERMISSIONS.READ">Read</option>
							<option :value="PERMISSIONS.READ_WRITE">Read &amp; Write</option>
							<option :value="PERMISSIONS.ADMIN">Admin</option>
						</select>
					</div>
				</div>

				<div class="add-action">
					<XButton
						type="submit"
						icon="plus"
						:loading="isMutating"
						:disabled="isMutating || selectedProjectId === 0"
						data-test="add-project-button"
					>
						Share project
					</XButton>
				</div>
			</form>

			<p
				v-if="actionError"
				role="alert"
				class="help is-danger"
			>
				{{ actionError }}
			</p>
			<p
				v-if="loadingShares"
				role="status"
				class="sub-note"
			>
				Loading shared projects...
			</p>
		</div>

		<div
			v-if="sharedRows.length > 0"
			class="has-horizontal-overflow"
		>
			<table
				class="ntable team-shared-table"
				data-test="shared-projects-table"
			>
				<thead>
					<tr>
						<th>Project</th>
						<th>Type</th>
						<th>Permission</th>
						<th>Actions</th>
					</tr>
				</thead>
				<tbody>
					<tr
						v-for="row in sharedRows"
						:key="row.project.id"
						:data-test="`shared-project-row-${row.project.id}`"
					>
						<td>
							<RouterLink :to="{name: 'project.index', params: {projectId: row.project.id}}">
								{{ row.project.title }}
							</RouterLink>
						</td>
						<td>
							<span class="pill">{{ getProjectTypeOption(row.project.project_type).badge }}</span>
						</td>
						<td>
							<div
								v-if="row.canManage"
								class="select is-small"
							>
								<select
									:value="row.permission"
									:disabled="isMutating"
									:aria-label="`Permission for ${row.project.title}`"
									:data-test="`permission-select-${row.project.id}`"
									@change="onPermissionChange(row.project.id, Number(($event.target as HTMLSelectElement).value) as Permission)"
								>
									<option :value="PERMISSIONS.READ">Read</option>
									<option :value="PERMISSIONS.READ_WRITE">Read &amp; Write</option>
									<option :value="PERMISSIONS.ADMIN">Admin</option>
								</select>
							</div>
							<span
								v-else
								class="pill"
							>{{ permissionLabel(row.permission) }}</span>
						</td>
						<td class="actions">
							<XButton
								v-if="row.canManage"
								variant="secondary"
								class="is-small is-danger"
								:disabled="isMutating"
								:data-test="`remove-project-${row.project.id}`"
								@click="removeProject(row.project.id)"
							>
								Remove
							</XButton>
							<span
								v-else
								class="muted"
							>Admin required</span>
						</td>
					</tr>
				</tbody>
			</table>
		</div>
		<p
			v-else-if="!loadingShares"
			class="p-4 sub-note"
			data-test="no-shared-projects"
		>
			No projects shared with this team yet.
		</p>
	</Card>
</template>

<script setup lang="ts">
import {computed, reactive, ref, watch} from 'vue'
import Card from '@/components/misc/Card.vue'
import {projectTeamsList} from '@/client/generated'
import {normalizeSharePermission, useCreateProjectTeamShareMutation, useDeleteProjectTeamShareMutation, useUpdateProjectTeamShareMutation} from '@/client/queries/projectShares'
import type {ProjectResponse} from '@/client/queries/projects'
import {useProjects} from '@/composables/useProjects'
import {PERMISSIONS, type Permission} from '@/constants/permissions'
import {getProjectTypeOption} from '@/constants/projectTypes'

const props = defineProps<{
	teamId: number
	teamName?: string
}>()

const projectList = useProjects()
const createShare = useCreateProjectTeamShareMutation()
const updateShare = useUpdateProjectTeamShareMutation()
const deleteShare = useDeleteProjectTeamShareMutation()

const permissionsByProject = reactive<Record<number, Permission>>({})
const loadingShares = ref(false)
const actionError = ref('')
const selectedProjectId = ref(0)
const selectedPermission = ref<Permission>(PERMISSIONS.READ)

const isMutating = computed(() =>
	createShare.isPending.value || updateShare.isPending.value || deleteShare.isPending.value,
)

const realProjects = computed<ProjectResponse[]>(() =>
	projectList.projectsArray.filter(p => p.id > 0),
)

function permissionLabel(permission: Permission): string {
	if (permission === PERMISSIONS.ADMIN) return 'Admin'
	if (permission === PERMISSIONS.READ_WRITE) return 'Read & Write'
	return 'Read'
}

async function loadTeamProjects() {
	if (props.teamId <= 0) return
	loadingShares.value = true
	actionError.value = ''
	const next: Record<number, Permission> = {}
	try {
		const toFetch: ProjectResponse[] = []
		for (const project of realProjects.value) {
			if (Array.isArray(project.teams)) {
				const match = project.teams.find(t => t.id === props.teamId)
				if (match) next[project.id] = normalizeSharePermission(match.permission)
			} else {
				toFetch.push(project)
			}
		}
		await Promise.all(toFetch.map(async project => {
			try {
				const {data} = await projectTeamsList({path: {project: project.id}})
				const match = (data ?? []).find(t => t.id === props.teamId)
				if (match) next[project.id] = normalizeSharePermission(match.permission)
			} catch {
				// Viewer may not have permission to list shares for this project.
			}
		}))
		for (const key of Object.keys(permissionsByProject)) {
			delete permissionsByProject[Number(key)]
		}
		Object.assign(permissionsByProject, next)
	} finally {
		loadingShares.value = false
	}
}

watch(
	() => `${props.teamId}:${realProjects.value.map(p => p.id).join(',')}`,
	() => { void loadTeamProjects() },
	{immediate: true},
)

const sharedRows = computed(() =>
	realProjects.value
		.filter(p => permissionsByProject[p.id] !== undefined)
		.map(project => ({
			project,
			permission: permissionsByProject[project.id],
			canManage: project.max_permission === PERMISSIONS.ADMIN,
		}))
		.sort((a, b) => a.project.title.localeCompare(b.project.title)),
)

const adminAddableProjects = computed(() =>
	realProjects.value
		.filter(p =>
			!p.is_archived &&
			p.max_permission === PERMISSIONS.ADMIN &&
			permissionsByProject[p.id] === undefined,
		)
		.sort((a, b) => a.title.localeCompare(b.title)),
)

async function addProject() {
	const projectId = selectedProjectId.value
	const permission = selectedPermission.value
	if (projectId <= 0 || props.teamId <= 0) return
	actionError.value = ''
	try {
		const created = await createShare.mutateAsync({projectId, teamId: props.teamId, permission})
		let effectivePermission = normalizeSharePermission(created?.permission ?? permission)
		if (permission !== PERMISSIONS.READ && effectivePermission !== permission) {
			const updated = await updateShare.mutateAsync({projectId, teamId: props.teamId, permission})
			effectivePermission = normalizeSharePermission(updated?.permission ?? permission)
		}
		permissionsByProject[projectId] = effectivePermission
		selectedProjectId.value = 0
		selectedPermission.value = PERMISSIONS.READ
	} catch {
		actionError.value = 'Could not share this project with the team. Check that you have Admin access.'
	}
}

async function onPermissionChange(projectId: number, permission: Permission) {
	actionError.value = ''
	const previous = permissionsByProject[projectId]
	permissionsByProject[projectId] = permission
	try {
		await updateShare.mutateAsync({projectId, teamId: props.teamId, permission})
	} catch {
		permissionsByProject[projectId] = previous
		actionError.value = 'Could not update the team permission for this project.'
	}
}

async function removeProject(projectId: number) {
	actionError.value = ''
	try {
		await deleteShare.mutateAsync({projectId, teamId: props.teamId})
		delete permissionsByProject[projectId]
	} catch {
		actionError.value = 'Could not remove this project from the team.'
	}
}
</script>

<style lang="scss" scoped>
.sub-note {
	color: var(--grey-600);
	font-size: 0.9rem;
	margin-block-end: 0.75rem;
}

.add-project-form {
	display: flex;
	flex-wrap: wrap;
	gap: 0.75rem;
	align-items: flex-end;
}

.add-field {
	flex: 1 1 220px;
}

.add-perm {
	flex: 0 1 180px;
}

.add-action {
	flex: 0 0 auto;
}
</style>
