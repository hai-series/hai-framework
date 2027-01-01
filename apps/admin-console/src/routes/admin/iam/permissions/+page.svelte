<!--
  Admin Console - 权限管理页面（使用 CrudPage）
-->
<script lang='ts'>
  import type { CrudOperations } from '@h-ai/kit'
  import type { PageData } from './$types'
  import { refreshAll } from '$app/navigation'
  import { core, HaiCommonError } from '@h-ai/core'
  import { kit } from '@h-ai/kit/client'
  import { Button, CrudPage, MetricCard, Modal, Popover, SensitiveOperationsForm, ui } from '@h-ai/ui'
  import AppliedFilters from '#lib/components/AppliedFilters.svelte'
  import RelatedRoles from '#lib/components/RelatedRoles.svelte'
  import { createPermissionCrud } from '#lib/crud/admin-crud.js'
  import * as m from '#lib/paraglide/messages.js'
  import { sensitiveFetch } from '#lib/services/sensitive-actions.svelte.js'

  interface PermissionItem {
    id: string
    code: string
    name: string
    description?: string | null
    resource?: string
    action?: string
    type?: 'menu' | 'api' | 'button'
    is_system: boolean
    sensitiveOperations?: string[] | null
  }

  interface Props {
    data: PageData & {
      permissions: PermissionItem[]
      total: number
      page: number
      pageSize: number
      permissionRolesMap: Record<string, string[]>
      resources: string[]
      actions: string[]
      search: string
      type: string
    }
  }

  const { data }: Props = $props()

  const { hasPerm } = ui.usePermission()
  const canCreate = $derived(hasPerm('permission:create') && hasPerm('permission:api:create'))
  const canDelete = $derived(hasPerm('permission:delete') && hasPerm('permission:api:delete'))

  const permissionCrud: CrudOperations = $derived(createPermissionCrud(data.permissionRolesMap))

  const crudData = $derived({
    items: data.permissions.map(permission => ({ ...permission })),
    total: data.total,
    page: data.page,
    pageSize: data.pageSize,
    filters: {
      search: data.search || undefined,
      type: data.type || undefined,
    },
  })

  const distributions = $derived([
    {
      key: 'resource',
      title: m.iam_permissions_stat_resources(),
      values: data.resources,
    },
    {
      key: 'action',
      title: m.iam_permissions_stat_actions(),
      values: data.actions,
    },
  ] as const)

  function handleBeforeDelete(item: Record<string, unknown>) {
    if (item.is_system) {
      return false
    }
    return true
  }

  const nav = kit.client.createSvelteKitNavAdapter()
  let editing = $state<PermissionItem | null>(null)

  async function saveOperations(operations: string[]) {
    if (!editing)
      return core.err(HaiCommonError.VALIDATION_ERROR)
    const response = await sensitiveFetch('iam.permissions.sensitiveOperations', `/api/iam/permissions/${encodeURIComponent(editing.id)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sensitiveOperations: operations }),
    })
    if (!response.ok)
      return core.err(HaiCommonError.INTERNAL_ERROR)
    await refreshAll()
    return core.ok(undefined)
  }
</script>

<svelte:head>
  <title>{m.iam_permissions_title()} - {m.app_title()}</title>
</svelte:head>

<!-- 总数来自整次查询，其余统计取自当前页。 -->
<div class='mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4' data-testid='permission-metrics'>
  <MetricCard title={m.iam_permissions_stat_total()} value={data.total}>
    {#snippet actions()}<span class='icon-[tabler--key] size-5 shrink-0 text-primary' aria-hidden='true'></span>{/snippet}
  </MetricCard>
  {#each distributions as group (group.key)}
    <MetricCard title={group.title} value={group.values.length}>
      {#snippet actions()}
        {#if data.permissions.length}
          {const title = $derived(m.iam_permissions_breakdown({ label: group.title }))}
          <Popover nativeTrigger align='end' ariaLabel={title} panelClass='w-64 p-3' triggerClass='btn btn-ghost btn-xs btn-square text-primary'>
            {#snippet triggerContent()}
              <span class='icon-[tabler--chart-bar] size-4.5' aria-hidden='true'></span>
              <span class='sr-only'>{title}</span>
            {/snippet}
            <h3 class='mb-2 text-sm font-medium'>{title}</h3>
            <ul class='max-h-[min(40dvh,18rem)] space-y-2 overflow-y-auto text-sm'>
              {#each [...group.values, ''] as key (key)}
                {const count = $derived(data.permissions.filter(item => (item[group.key] || '') === key).length)}
                {const value = $derived(key || m.iam_permissions_unspecified())}
                {#if count}
                  <li>
                    <div class='flex items-baseline justify-between gap-3'>
                      <span class='wrap-anywhere'>{value}</span>
                      <span class='font-medium tabular-nums'>{count}</span>
                    </div>
                    <progress class='progress progress-primary block h-1 w-full' aria-label={value} value={count} max={data.permissions.length}></progress>
                  </li>
                {/if}
              {/each}
            </ul>
          </Popover>
        {/if}
      {/snippet}
    </MetricCard>
  {/each}
  <MetricCard title={m.iam_permissions_stat_system()} value={data.permissions.filter(p => p.is_system).length}>
    {#snippet actions()}<span class='icon-[tabler--shield-check] size-5 shrink-0 text-emerald-600' aria-hidden='true'></span>{/snippet}
  </MetricCard>
</div>

<CrudPage
  title={false}
  crud={permissionCrud}
  form={{ errorDisplay: 'inline' }}
  data={crudData}
  pagination={{ showTotal: false }}
  permissions={{ create: canCreate, update: false, delete: canDelete }}
  onbeforedelete={handleBeforeDelete}
  {nav}
>
  {#snippet filterSummary()}
    <AppliedFilters crud={permissionCrud} values={crudData.filters} />
  {/snippet}
  {#snippet detailExtra(item)}
    <RelatedRoles names={data.permissionRolesMap[String(item.code)] ?? []} />
  {/snippet}
  {#snippet listItemActions(item)}
    {#if data.iamPublicConfig.reauthentication.enabled && hasPerm('permission:manage')}
      <Button size='xs' variant='ghost' onclick={() => { editing = data.permissions.find(permission => permission.id === item.id) ?? null }}>{m.security_sensitive_operations()}</Button>
    {/if}
  {/snippet}
</CrudPage>

<!-- hai-allow CRUD003 -- 敏感操作绑定使用独立 SensitiveOperationsForm，非普通资源编辑 -->
<Modal open={!!editing} title={m.security_sensitive_operations()} onclose={() => { editing = null }}>
  {#if editing}
    {#key editing.id}
      <p class='mb-3 text-sm font-medium'>{editing.code}</p>
      <SensitiveOperationsForm operations={editing.sensitiveOperations ?? []} onsubmit={saveOperations} ondone={() => { editing = null }} />
    {/key}
  {/if}
</Modal>
