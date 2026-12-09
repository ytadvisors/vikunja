export const PROJECT_TYPES = {
	TASK: 'task',
	CUSTOMER: 'customer',
	JOB_C2C: 'job_c2c',
} as const

export type ProjectType = typeof PROJECT_TYPES[keyof typeof PROJECT_TYPES]

export interface ProjectTypeOption {
	value: ProjectType
	label: string
	badge: string
	description: string
}

export const PROJECT_TYPE_OPTIONS: readonly ProjectTypeOption[] = [
	{
		value: PROJECT_TYPES.TASK,
		label: 'Task Flow',
		badge: 'Task',
		description: 'Standard work tracking across Backlog, To-Do, In Progress, In Review, Blocked, and Done.',
	},
	{
		value: PROJECT_TYPES.CUSTOMER,
		label: 'Customer Flow',
		badge: 'Customer',
		description: 'Sales and client lifecycle from New / Backlog through Discovery, Proposal, Onboarding, and Active Customer.',
	},
	{
		value: PROJECT_TYPES.JOB_C2C,
		label: 'Job / C2C Flow',
		badge: 'Job / C2C',
		description: 'Recruiting and C2C pipeline from Intake and Matching through Interviews, Offer, and Placed Contract.',
	},
]

export function normalizeProjectType(value: unknown): ProjectType {
	if (value === PROJECT_TYPES.CUSTOMER || value === PROJECT_TYPES.JOB_C2C) {
		return value
	}
	return PROJECT_TYPES.TASK
}

export function getProjectTypeOption(value: unknown): ProjectTypeOption {
	const normalized = normalizeProjectType(value)
	return PROJECT_TYPE_OPTIONS.find(option => option.value === normalized) ?? PROJECT_TYPE_OPTIONS[0]
}
