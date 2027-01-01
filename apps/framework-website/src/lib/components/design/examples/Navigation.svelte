<script lang='ts'>
  import { WorkspaceLayout, WorkspaceNavigation } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const { count = 3 }: { count?: number } = $props()
  const names = [
    m.ui_nav_studio(),
    m.ui_nav_insights(),
    m.ui_nav_mobile(),
    m.ui_nav_store(),
    m.ui_nav_catalog(),
    m.ui_nav_orders(),
    m.ui_nav_stock(),
    m.ui_nav_support(),
    m.ui_nav_api(),
    m.ui_nav_account(),
    m.ui_nav_audit(),
    m.ui_nav_alerts(),
    m.ui_nav_handbook(),
    m.ui_nav_migration(),
    m.ui_nav_training(),
    m.ui_nav_review(),
  ]
  const categories = [
    m.ui_nav_product(),
    m.ui_nav_operations(),
    m.ui_nav_platform(),
    m.ui_nav_delivery(),
  ]
  const pages = $derived(names.slice(0, count).map((label, i) => ({ label, href: `#project-${i + 1}` })))
  const items = $derived(count > 12
    ? categories.map((label, i) => ({
      label,
      children: pages.slice(i * 4, i * 4 + 4),
    }))
    : pages)
  let current = $state('#project-1')
  const active = $derived(pages.findIndex(item => item.href === current))
  const tasks = [
    m.ui_nav_flow(),
    m.ui_nav_small(),
    m.ui_nav_languages(),
    m.ui_nav_inputs(),
  ]
  const done = $state(names.map((_, i) => tasks.map((_, step) => step < (i + 2) % 5)))
</script>

<div class='flex h-[30rem] min-w-0 flex-col overflow-hidden rounded-box'>
  <WorkspaceNavigation {items} {current} label={m.ui_nav_projects()} onselect={href => current = href}>
    {#snippet children(navigation)}
      <WorkspaceLayout {navigation} title={pages[active].label}>
        <div class='rounded-box bg-primary p-5 text-primary-content'>
          <div class='mb-3 flex items-center justify-between gap-2'>
            <strong>{m.ui_table_progress()}</strong>
            <span>{done[active].filter(Boolean).length} / {tasks.length}</span>
          </div>
          <progress class='progress w-full text-primary-content' value={done[active].filter(Boolean).length} max={tasks.length} aria-label={m.ui_nav_check()}></progress>
        </div>
        <h3 class='mt-4 font-semibold'>{m.ui_nav_check()}</h3>
        {#each tasks as task, i (task)}
          <label class='flex min-h-12 items-center gap-3 border-b border-base-300'>
            <input type='checkbox' class='checkbox checkbox-sm checkbox-primary' bind:checked={done[active][i]} />
            <span class={{ 'line-through': done[active][i] }}>{task}</span>
          </label>
        {/each}
      </WorkspaceLayout>
    {/snippet}
  </WorkspaceNavigation>
</div>
