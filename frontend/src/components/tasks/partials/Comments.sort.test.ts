import {ref} from 'vue'
import {shallowMount} from '@vue/test-utils'
import {beforeEach, describe, expect, it, vi} from 'vitest'

const state = vi.hoisted(() => ({
	commentSortOrder: undefined as 'asc' | 'desc' | undefined,
	queriedOrders: [] as string[],
}))

vi.mock('@/i18n', () => ({i18n: {global: {t: (k: string) => k}}}))
vi.mock('@/components/input/Reactions.vue', () => ({default: {name: 'Reactions', render: () => null}}))
vi.mock('vue-i18n', async importOriginal => ({...await importOriginal<typeof import('vue-i18n')>(), useI18n: () => ({t: (k: string) => k})}))
vi.mock('@tanstack/vue-query', async importOriginal => ({
	...await importOriginal<typeof import('@tanstack/vue-query')>(),
	useQuery: (opts: {value?: {queryKey?: unknown[]}}) => {
		const val = typeof opts === 'function' ? (opts as () => {queryKey?: unknown[]})() : opts?.value
		if (Array.isArray(val?.queryKey) && typeof val.queryKey[2] === 'string') {
			state.queriedOrders.push(val.queryKey[2])
		}
		return {data: ref({items: [], total_pages: 1}), isLoading: ref(false)}
	},
}))
vi.mock('@/stores/config', () => ({useConfigStore: () => ({task_comments_enabled: true})}))
vi.mock('@/stores/auth', () => ({
	useAuthStore: () => ({
		info: {id: 1},
		session: {id: 1, type: 1},
		isLinkShareAuth: false,
		settings: {frontend_settings: {comment_sort_order: state.commentSortOrder}},
	}),
}))
vi.mock('@/client/queries/account', () => ({useUpdateFrontendSettingsMutation: () => ({mutateAsync: vi.fn()})}))
vi.mock('@/client/queries/attachments', () => ({useUploadAttachmentsMutation: () => ({mutateAsync: vi.fn()})}))
vi.mock('@/client/queries/comments', () => ({
	commentsQuery: (taskId: number, order: 'asc' | 'desc', page: number) => ({queryKey: ['comments', taskId, order, page]}),
	useCreateCommentMutation: () => ({isPending: ref(false), mutateAsync: vi.fn()}),
	useUpdateCommentMutation: () => ({isPending: ref(false), mutateAsync: vi.fn()}),
	useDeleteCommentMutation: () => ({isPending: ref(false), mutateAsync: vi.fn()}),
}))

import Comments from './Comments.vue'

describe('Comments.vue sort order fallback (#1801)', () => {
	beforeEach(() => {
		state.queriedOrders = []
	})

	it('queries comments with desc (newest first) when comment_sort_order is unset', () => {
		state.commentSortOrder = undefined
		shallowMount(Comments, {
			props: {taskId: 1801, projectId: 6},
			global: {mocks: {$t: (k: string) => k}},
		})
		expect(state.queriedOrders).toContain('desc')
	})

	it('honors explicit asc user preference', () => {
		state.commentSortOrder = 'asc'
		shallowMount(Comments, {
			props: {taskId: 1801, projectId: 6},
			global: {mocks: {$t: (k: string) => k}},
		})
		expect(state.queriedOrders).toContain('asc')
	})
})
