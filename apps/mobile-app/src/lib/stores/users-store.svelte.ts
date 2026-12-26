import { core, HaiCommonError } from '@h-ai/core'
import { ui } from '@h-ai/ui/i18n'
import * as m from '#lib/paraglide/messages.js'
import { mobileApiClient } from '../api.js'

type UsersPage = Extract<
  Awaited<ReturnType<typeof mobileApiClient.iam.users.list>>,
  { success: true }
>['data']

export type IamUserListItem = UsersPage['items'][number]

const PAGE_SIZE = 20

let users = $state<IamUserListItem[]>([])
let total = $state(0)
let page = $state(0)
let loading = $state(false)
let error = $state<string | null>(null)

const hasMore = $derived(users.length < total || page === 0)

let revision = 0

async function fetchUsers(nextPage: number, append: boolean): Promise<void> {
  const version = ++revision
  if (!append) {
    users = []
    total = 0
    page = 0
  }
  loading = true
  error = null
  const result = await mobileApiClient.iam.users.list({ page: nextPage, pageSize: PAGE_SIZE })
  if (version !== revision)
    return
  if (!result.success) {
    users = []
    total = 0
    page = 0
    error = result.error.code === HaiCommonError.REQUEST_ACCESS_DENIED.code
      ? ui.authErrorMessage(result.error)
      : core.error.formatMessage({
          message: m.users_error_title(),
          traceId: result.error.traceId,
        })
    loading = false
    return
  }

  page = nextPage
  total = result.data.total
  users = append
    ? [
        ...users,
        ...result.data.items,
      ]
    : result.data.items
  loading = false
}

export function currentUsers(): IamUserListItem[] {
  return users
}

export function currentUsersTotal(): number {
  return total
}

export function isUsersLoading(): boolean {
  return loading
}

export function currentUsersError(): string | null {
  return error
}

export function hasMoreUsers(): boolean {
  return hasMore
}

export async function refreshUsers(): Promise<void> {
  await fetchUsers(1, false)
}

export async function loadMoreUsers(): Promise<void> {
  if (loading || !hasMore)
    return

  await fetchUsers(page + 1, true)
}
