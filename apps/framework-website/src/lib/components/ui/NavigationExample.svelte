<script lang='ts'>
  import type { WorkspaceNavigationItem } from '@h-ai/ui'
  import type { Values } from './examples.js'
  import { Avatar, WorkspaceLayout, WorkspaceNavigation } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'
  import { navigationProjects } from './scenarios.js'

  const { values, report }: { values: Values, report: (name: string) => void } = $props()
  // items 只由预设生成，地址不向参数编辑器开放。
  const items = $derived(values.items as WorkspaceNavigationItem[])
  const mode = $derived(values.mode === 'tree' || values.mode === 'vertical' || values.mode === 'horizontal'
    ? values.mode
    : 'auto')
  const projects = navigationProjects()
  const tasks = [
    m.ui_nav_flow(),
    m.ui_nav_small(),
    m.ui_nav_languages(),
    m.ui_nav_inputs(),
  ]
  let current = $derived(String(values.current))
  const project = $derived(projects.find(entry => entry.href === current) ?? projects[0])
  const done = $state(Object.fromEntries(projects.map(({ href }, i) => [
    href,
    tasks.map((_, step) => step < (i + 2) % 5),
  ])))
  const number = $derived(done[project.href].filter(Boolean).length)
</script>

<div class='flex h-[29rem] min-w-0 flex-col overflow-hidden rounded-box border border-base-content/15 bg-base-100 text-base-content' data-testid='project-workspace'>
  <WorkspaceNavigation {items} label={String(values.label)} {current} {mode} onselect={(href) => {
    current = href
    report('onselect')
  }}>
    {#snippet children(navigation)}
      <WorkspaceLayout {navigation} title={project.label}>
        {#snippet actions()}<Avatar name='Yuki Tanaka' size='sm' />{/snippet}
        <div class='rounded-box bg-primary p-5 text-primary-content'>
          <div class='flex items-center justify-between gap-3'>
            <span class='flex items-center gap-2 text-sm'><span aria-hidden='true' class='icon-[tabler--stack-2] size-5'></span>{project.label}</span>
            <span class='text-sm tabular-nums'>{number} / {tasks.length}</span>
          </div>
          <strong class='my-3 block text-3xl tabular-nums'>{Math.round(number / tasks.length * 100)}%</strong>
          <div role='progressbar' aria-label={m.ui_table_progress()} aria-valuenow={number} aria-valuemin='0' aria-valuemax={tasks.length}
               class='h-1.5 overflow-hidden rounded-full bg-current/20'>
            <div class='h-full rounded-full bg-current' style:width={`${number / tasks.length * 100}%`}></div>
          </div>
        </div>
        <h3 class='mt-5 mb-1 text-sm font-semibold'>{m.ui_nav_check()}</h3>
        {#each tasks as task, index (task)}
          <label class='flex min-h-12 cursor-pointer items-center gap-3 border-b border-base-content/10 py-2 text-sm'>
            <input type='checkbox' class='checkbox checkbox-sm checkbox-primary' bind:checked={done[project.href][index]} />
            <span class={done[project.href][index] ? 'line-through text-base-content/65' : ''}>{task}</span>
          </label>
        {/each}
      </WorkspaceLayout>
    {/snippet}
  </WorkspaceNavigation>
</div>
