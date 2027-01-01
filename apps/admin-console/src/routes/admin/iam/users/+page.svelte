<!--
  Admin Console - 用户管理页面（使用 CrudPage）
-->
<script lang='ts'>
  import type { CrudOperations } from '@h-ai/kit'
  import type { PageData } from './$types'
  import { refreshAll } from '$app/navigation'
  import { kit } from '@h-ai/kit/client'
  import { Avatar, Button, CrudPage, ui } from '@h-ai/ui'
  import AppliedFilters from '#lib/components/AppliedFilters.svelte'
  import InviteUserDialog from '#lib/components/InviteUserDialog.svelte'
  import RelatedRoles from '#lib/components/RelatedRoles.svelte'
  import { createUserCrud } from '#lib/crud/admin-crud.js'
  import * as m from '#lib/paraglide/messages.js'

  interface UserData {
    id: string
    username: string
    email: string
    display_name: string | null
    avatar: string | null
    accountStatus: 'active' | 'dormant' | 'closed'
    roles: string[]
    roleIds: string[]
    created_at: Date
    updated_at: Date
  }

  interface RoleData {
    id: string
    code: string
    name: string
  }

  interface Props {
    data: PageData & {
      users: UserData[]
      roles: RoleData[]
      total: number
      page: number
      pageSize: number
      search: string
      accountStatus: string
      role: string
      sortBy: string
      sortDirection: string
    }
  }

  const { data }: Props = $props()
  let inviteOpen = $state(false)

  // 权限
  const { hasPerm } = ui.usePermission()
  const canCreate = $derived(hasPerm('user:create') && hasPerm('user:api:create'))
  const canUpdate = $derived(hasPerm('user:update') && hasPerm('user:api:update'))
  const canDelete = $derived(hasPerm('user:delete') && hasPerm('user:api:delete'))

  // 创建 CRUD 定义（传入 roles 选项）
  const userCrud: CrudOperations = $derived(createUserCrud(data.roles))

  const columns = $derived(new Map(userCrud.toTableColumns().map(column => [column.key, column])))
  function field(item: Record<string, unknown>, key: string) {
    return columns.get(key)?.render?.(item) ?? String(item[key] ?? '')
  }

  const statuses = $derived([
    {
      value: '',
      label: m.directory_all(),
    },
    {
      value: 'active',
      label: m.account_active(),
    },
    {
      value: 'dormant',
      label: m.account_dormant(),
    },
    {
      value: 'closed',
      label: m.account_closed(),
    },
  ])

  // 转换数据格式：roleIds 用于编辑，roles（名称数组）用于显示
  const crudData = $derived({
    items: data.users.map(u => ({
      ...u,
      roleNames: u.roles,
      roles: u.roleIds,
    })),
    total: data.total,
    page: data.page,
    pageSize: data.pageSize,
    filters: {
      search: data.search || undefined,
      authSource: data.authSource || undefined,
      accountStatus: data.accountStatus || undefined,
      role: data.role || undefined,
      sortBy: data.sortBy || undefined,
      sortDirection: data.sortDirection || undefined,
    },
  })

  /** 用户列表后端实际支持的排序列；角色为当前页关联数据，不能伪装成服务端排序。 */
  const userSortableColumns = $derived([
    {
      key: 'username',
      label: m.iam_users_col_username(),
    },
    {
      key: 'email',
      label: m.iam_users_col_email(),
    },
    {
      key: 'accountStatus',
      label: m.account_state(),
    },
    {
      key: 'created_at',
      label: m.iam_users_col_created_at(),
    },
  ])

  // 刷新用户列表及角色关联。
  async function handleAfterSubmit() {
    await refreshAll()
  }

  const nav = kit.client.createSvelteKitNavAdapter()
</script>

<svelte:head>
  <title>{m.iam_users_title()} - {m.app_title()}</title>
</svelte:head>

{#snippet accountState(item: Record<string, unknown>)}
  <span class={[
    'state',
    { active: item.accountStatus === 'active', dormant: item.accountStatus === 'dormant' },
  ]}>
    <span class='size-1.5 shrink-0 rounded-full bg-current' aria-hidden='true'></span>{field(item, 'accountStatus')}
  </span>
{/snippet}

{#snippet roleTag(roles: string)}
  {#if roles}
    <span title={roles} class='inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-field bg-primary/[.07] px-2 py-1 text-xs font-medium'>
      <span class='icon-[tabler--shield-check] size-4 shrink-0 hai-fg-primary' aria-hidden='true'></span>
      <span class='truncate'>{roles}</span>
    </span>
  {:else}
    <span class='text-base-content/70'>—</span>
  {/if}
{/snippet}

{#snippet identity(item: Record<string, unknown>)}
  {const name = $derived(field(item, 'username'))}
  <span class='flex min-h-12 min-w-0 items-center gap-2.5 text-left' title={name}>
    <span class='flex shrink-0' aria-hidden='true'><Avatar name={name} size='sm' /></span>
    <span class='min-w-0'>
      <span class='block truncate font-semibold hai-fg-primary'>{name}</span>
      {#if item.display_name && item.display_name !== name}
        <span class='block truncate text-xs text-base-content/75'>{String(item.display_name)}</span>
      {/if}
    </span>
  </span>
{/snippet}

<div class='directory flex min-h-0 min-w-0 flex-1 flex-col'>
  <CrudPage
    pagination={{ showTotal: false }}
    title={false}
    crud={userCrud}
    quickFilter={{
      key: 'accountStatus',
      label: m.account_state(),
      options: statuses,
    }}
    responsiveCards
    data={crudData}
    permissions={{ create: canCreate, update: canUpdate, delete: canDelete }}
    form={{
      errorDisplay: 'inline',
      passwordPolicy: data.iamPublicConfig.password,
      variant: 'drawer',
      drawerWidth: '44rem',
      columns: 2,
      labelPosition: 'top',
    }}
    density='compact'
    detailColumns={['username']}
    sortableColumns={userSortableColumns}
    onaftersubmit={handleAfterSubmit}
    {nav}
  >
    {#snippet toolbarLeading()}
      <div class='flex flex-wrap items-center gap-2.5'>
        <h2 class='text-xl font-semibold tracking-tight'>{m.directory_people()}</h2>
        <span role='status' class='rounded-field bg-base-200 px-2 py-1 text-xs font-medium tabular-nums text-base-content/80'>
          {m.directory_count({ count: data.total })}
        </span>
      </div>
    {/snippet}
    {#snippet card(item, actions, openDetail)}
      <article class='flex min-w-0 flex-col rounded-box border border-base-content/15 bg-base-100 px-3.5 pt-2 pb-1.5 text-sm focus-within:border-primary'>
        <div class='flex items-center justify-between gap-2'>
          <button type='button' onclick={openDetail} class='min-w-0 cursor-pointer rounded-field hover:underline'>
            {@render identity(item)}
          </button>
          {@render accountState(item)}
        </div>
        <p class='mb-3 truncate text-xs text-base-content/80'>
          {field(item, 'email') || `${field(item, 'accountType')} · ${field(item, 'authSource')}`}
        </p>
        <div class='mt-auto flex items-center justify-between gap-1 border-t border-base-content/10 pt-1.5'>
          {@render roleTag(field(item, 'roles'))}
          <div class='card-actions flex shrink-0 gap-0.5'>{@render actions()}</div>
        </div>
      </article>
    {/snippet}
    {#snippet tableCell(item, key)}
      {const value = $derived(field(item, key))}
      {#if key === 'username'}
        {@render identity(item)}
      {:else if key === 'accountStatus'}
        {@render accountState(item)}
      {:else if key === 'roles'}
        {@render roleTag(value)}
      {:else if key === 'authSource'}
        <span class='inline-flex items-center gap-1.5'>
          <span class='icon-[tabler--fingerprint] size-4 shrink-0 text-base-content/65' aria-hidden='true'></span>{value}
        </span>
      {:else if key === 'lastLoginAt' || key === 'accountExpiresAt'}
        <span class='block max-w-28 text-balance whitespace-normal tabular-nums text-base-content/80'>{value}</span>
      {:else}
        <span title={value} class='block truncate tabular-nums text-base-content/80'>{value || '—'}</span>
      {/if}
    {/snippet}
    {#snippet filterSummary()}
      <AppliedFilters crud={userCrud} values={crudData.filters} />
    {/snippet}
    {#snippet detailExtra(item)}
      <RelatedRoles names={data.users.find(user => user.id === item.id)?.roles ?? []} />
    {/snippet}
    {#snippet toolbarActions()}
      {#if canCreate && data.iamPublicConfig.initialCredentials.enabled}<Button variant='outline' onclick={() => { inviteOpen = true }} data-testid='invite-user'>{m.invitation_title()}</Button>{/if}
    {/snippet}
  </CrudPage>
</div>

<InviteUserDialog open={inviteOpen} mode={data.iamPublicConfig.passwordReset.mode} roles={data.roles} onclose={() => { inviteOpen = false }} onrefresh={handleAfterSubmit} />

<style>
  .state {
    display: inline-flex;
    align-items: center;
    gap: .375rem;
    padding: .25rem .625rem;
    background: var(--color-base-200);
    font-size: .75rem;
    font-weight: 550;
    border-radius: 99px;
    white-space: nowrap;
  }
  .state.active {
    background: color-mix(in srgb, var(--color-success) 12%, transparent);
  }
  .state.active > span {
    background: var(--color-success);
  }
  .state.dormant {
    background: color-mix(in srgb, var(--color-warning) 14%, transparent);
  }
  .state.dormant > span {
    background: var(--color-warning);
  }
  .directory :global(.hai-crud-scroll table[data-density]) {
    --hai-table-col-min: 5rem;
    --table-x: clamp(.5rem, .65vw, .75rem);
  }
  .directory :global(.hai-crud-scroll tbody button:focus-visible) {
    outline-offset: -2px;
  }

  .card-actions :global(button) {
    min-width: 2.75rem;
    min-height: 2.75rem;
  }
</style>
