<!-- 角色详情只查看已分配的权限。授权仍由原编辑表单完成。 -->
<script lang='ts'>
  import { resolve } from '$app/paths'
  import { MasterDetail, TreeView, ui } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  interface Permission {
    code: string
    name: string
    description?: string
  }

  interface Props {
    role: { code: string, permissions: string[] }
    permissions: Record<string, Permission[]>
  }

  const { role, permissions }: Props = $props()
  const { hasPerm } = ui.usePermission()
  let selected = $state<string>()
  let query = $state('')

  const groups = $derived.by(() => {
    const assigned = new Set(role.permissions)
    const result = Object.entries(permissions).map(([resource, items]) => ({
      id: `group:${resource}`,
      label: resource,
      items: items.filter(item => assigned.has(item.code)),
    })).filter(group => group.items.length)
    // 两次查询之间权限定义可能发生变化，仍展示角色携带的原始代码。
    const known = new Set(result.flatMap(group => group.items.map(item => item.code)))
    const remaining = role.permissions.filter(code => !known.has(code))
    if (remaining.length) {
      result.push({
        id: 'unlisted',
        label: m.iam_roles_unlisted(),
        items: remaining.map(code => ({ name: code, code })),
      })
    }
    return result
  })
  const nodes = $derived(groups.map(group => ({
    id: group.id,
    label: group.label,
    children: group.items.map(item => ({
      id: `permission:${item.code}`,
      label: item.name,
      description: item.code,
    })),
  })))
  const visible = $derived(groups.map(group => ({
    ...group,
    items: group.items.filter(item => !selected || selected === group.id || selected === `permission:${item.code}`),
  })).filter(group => group.items.length))
</script>

<div class='mb-3 flex flex-wrap items-center justify-between gap-2 text-sm' data-testid='role-inspect'>
  <div class='flex flex-wrap items-center gap-2'>
    <h3 class='font-medium'>{m.iam_roles_form_permissions()} · {m.iam_roles_permission_count({ count: role.permissions.length })}</h3>
    {#if selected}
      <button type='button' class='text-xs text-primary hover:underline' onclick={() => {
        query = ''
        selected = undefined
      }}>{m.action_view_all()}</button>
    {/if}
  </div>
  {#if hasPerm('user:read')}
    <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- 用户列表路径已由 resolve 生成，只追加角色筛选。 -->
    <a href={`${resolve('admin/iam/users')}?role=${encodeURIComponent(role.code)}`} class='inline-flex items-center gap-1 text-primary hover:underline'>
      {m.iam_roles_view_users()}<span aria-hidden='true' class='icon-[tabler--arrow-up-right] size-4'></span>
    </a>
  {/if}
</div>

{#snippet details()}
  {#key selected}
    <div class='divide-y divide-base-content/10 px-4 text-sm'>
      {#each visible as group (group.id)}
        <section class='space-y-3 py-3'>
          <h4 class='flex items-center gap-2 font-semibold text-primary'>
            <span class='icon-[tabler--folder] size-4 shrink-0' aria-hidden='true'></span>
            <span class='wrap-anywhere'>{group.label}</span>
          </h4>
          <div class='grid gap-x-4 gap-y-3 [grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr))]'>
            {#each group.items as item (item.code)}
              <div class='space-y-1 wrap-anywhere'>
                {#if item.name !== item.code}<p>{item.name}</p>{/if}
                <code class='block text-xs text-base-content/75'>{item.code}</code>
                {#if item.description}<p class='text-xs text-base-content/65'>{item.description}</p>{/if}
              </div>
            {/each}
          </div>
        </section>
      {/each}
    </div>
  {/key}
{/snippet}

{#if groups.length}
  <MasterDetail class='h-[clamp(16rem,40dvh,26rem)]' active={!!selected} onback={() => selected = undefined} detail={details}>
    {#snippet list()}
      <TreeView {nodes} bind:selected bind:query searchable ariaLabel={m.iam_roles_form_permissions()} class='p-2'>
        {#snippet item(node)}
          <span class='min-w-0 flex-1 wrap-anywhere'>{node.label}
            {#if node.description && node.label !== node.description}
              <span class='block text-xs text-base-content/65'>{node.description}</span>
            {/if}
          </span>
          {#if node.children}
            <span class='rounded bg-base-content/5 px-1.5 text-xs tabular-nums'>{node.children.length}</span>
          {/if}
        {/snippet}
      </TreeView>
    {/snippet}
    {#snippet empty()}
      <div class='min-h-0 overflow-auto'>{@render details()}</div>
    {/snippet}
  </MasterDetail>
{/if}
