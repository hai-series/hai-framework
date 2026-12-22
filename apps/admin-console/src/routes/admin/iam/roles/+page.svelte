<!--
  Admin Console - 角色管理页面（使用 CrudPage）
-->
<script lang='ts'>
  import type { CrudOperations } from '@h-ai/kit'
  import type { PageData } from './$types'
  import { kit } from '@h-ai/kit/client'
  import { CrudPage, ui } from '@h-ai/ui'
  import AppliedFilters from '#lib/components/AppliedFilters.svelte'
  import RolePermissions from '#lib/components/RolePermissions.svelte'
  import { createRoleCrud } from '#lib/crud/admin-crud.js'
  import * as m from '#lib/paraglide/messages.js'

  interface Props {
    data: PageData
  }

  const { data }: Props = $props()

  const { hasPerm } = ui.usePermission()
  const canCreate = $derived(hasPerm('role:create') && hasPerm('role:api:create'))
  const canUpdate = $derived(hasPerm('role:update') && hasPerm('role:api:update'))
  const canDelete = $derived(hasPerm('role:delete') && hasPerm('role:api:delete'))

  const roleCrud: CrudOperations = $derived(createRoleCrud(data.permissions))

  const crudData = $derived({
    items: data.roles.map(role => ({ ...role })),
    total: data.total,
    page: data.page,
    pageSize: data.pageSize,
    filters: {
      search: data.search || undefined,
    },
  })

  function handleBeforeDelete(item: Record<string, unknown>) {
    if (item.isSystem) {
      return false
    }
    return true
  }

  const nav = kit.client.createSvelteKitNavAdapter()
</script>

<svelte:head>
  <title>{m.iam_roles_title()} - {m.app_title()}</title>
</svelte:head>

<CrudPage
  crud={roleCrud}
  data={crudData}
  permissions={{ create: canCreate, update: canUpdate, delete: canDelete }}
  form={{
    variant: 'modal',
    modalWidth: 'min(60rem, calc(100vw - 2rem))',
    columns: 2,
    labelPosition: 'top',
  }}
  density='compact'
  showResultCount
  pagination={{
    showTotal: false,
    showSizeChanger: true,
    showJumper: true,
    pageSizeOptions: [10, 20, 50],
  }}
  onbeforedelete={handleBeforeDelete}
  {nav}
>
  {#snippet filterSummary()}
    <AppliedFilters crud={roleCrud} values={crudData.filters} />
  {/snippet}
  {#snippet detailExtra(item)}
    {@const role = data.roles.find(row => row.id === item.id)}
    {#if role}
      {#key role.id}
        <RolePermissions {role} permissions={data.permissions} />
      {/key}
    {/if}
  {/snippet}
</CrudPage>
