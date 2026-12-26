import { ui } from '@h-ai/ui/components/scenes/crud/index'
import { desktopApiClient } from './api.js'
import { desktopM as m } from './messages.svelte.js'

const sortKeys = ['username', 'email', 'accountStatus'] as const

/** 只暴露服务端接受的排序字段。分页、重试和迟到响应交给列表控制器。 */
export const users = ui.defineCrud({
  name: 'desktop-users',
  label: () => m('nav_users'),
  defaultPageSize: 20,
  searchPlaceholder: () => m('users_search'),
  fields: [
    {
      id: 'id',
      label: 'ID',
      type: 'text',
      width: '8rem',
    },
    {
      id: 'username',
      label: () => m('username'),
      type: 'text',
    },
    {
      id: 'email',
      label: () => m('email'),
      type: 'email',
    },
    {
      id: 'accountStatus',
      label: () => m('status'),
      type: 'text',
      align: 'center',
      width: '6rem',
      render: value => value === 'active'
        ? m('account_active')
        : value === 'dormant'
          ? m('account_dormant')
          : m('account_closed'),
    },
  ],
  api: {
    async list(params) {
      const result = await desktopApiClient.iam.users.list({
        page: Number(params.page),
        pageSize: Number(params.pageSize),
        search: String(params.search ?? '').trim() || undefined,
        sortBy: sortKeys.find(key => key === params.sortBy) ?? 'username',
        sortDirection: params.sortBy && params.sortDirection === 'desc'
          ? 'desc'
          : 'asc',
      })
      if (!result.success)
        throw new Error(m('users_failed'), { cause: result.error })
      return result.data
    },
  },
})
