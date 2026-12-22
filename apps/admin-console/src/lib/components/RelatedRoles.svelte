<!-- 在用户或权限详情展示完整关联角色，列表中仍保留紧凑预览。 -->
<script lang='ts'>
  import { resolve } from '$app/paths'
  import { Badge, ui } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const { names }: { names: string[] } = $props()
  const { hasPerm } = ui.usePermission()
  const canReadRoles = $derived(hasPerm('role:read'))
</script>

<h3 class='mb-2 text-sm font-medium'>{m.iam_permissions_col_roles()}</h3>
<div class='flex flex-wrap gap-2 text-sm'>
  {#each names as name, index (`${name}:${index}`)}
    {#if canReadRoles}
      <!-- eslint-disable-next-line svelte/no-navigation-without-resolve -- 路径已由 resolve 生成，角色名称作为查询值编码。 -->
      <a href={`${resolve('admin/iam/roles')}?search=${encodeURIComponent(name)}`}
         class='inline-flex min-h-8 max-w-full items-center gap-1 rounded-field bg-primary/8 px-2 text-primary hover:bg-primary/15'>
        <span class='wrap-anywhere'>{name}</span>
        <span class='icon-[tabler--arrow-up-right] size-3.5 shrink-0' aria-hidden='true'></span>
      </a>
    {:else}
      <Badge variant='ghost'>{name}</Badge>
    {/if}
  {:else}
    <span class='text-base-content/65'>{m.iam_permissions_no_roles()}</span>
  {/each}
</div>
