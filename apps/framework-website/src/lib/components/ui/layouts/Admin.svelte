<script lang='ts'>
  import { Avatar, Badge, DataTable, MetricCard, SplitPane, WorkspaceLayout } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'
  import Settings from './Settings.svelte'

  const sections = [
    m.ui_overview(),
    m.ui_members(),
    m.ui_settings(),
  ]
  const icons = ['icon-[tabler--layout-dashboard]', 'icon-[tabler--users]', 'icon-[tabler--settings]']
  let section = $state(0)
  const rows = ['Yuki', 'Mina', 'Lin', 'Sam'].map((name, id) => ({
    id,
    name,
    status: m.ui_active(),
  }))
</script>

<SplitPane class='h-[31rem] bg-base-200/70 @container' width={196} minSecond={320} breakpoint={620}>
  {#snippet first()}
    <nav class='flex flex-wrap gap-1 bg-base-100 p-3 @min-[620px]:h-full @min-[620px]:flex-col'>
      <b class='mb-3 hidden p-3 text-lg @min-[620px]:block'>hai / studio</b>
      {#each sections as label, index (label)}
        <button type='button' class='btn btn-ghost btn-sm justify-start' class:btn-active={section === index}
                onclick={() => section = index}>
          <span class='{icons[index]} size-4'></span>{label}
        </button>
      {/each}
    </nav>
  {/snippet}
  <WorkspaceLayout title={sections[section]}>
    {#snippet actions()}<Avatar name='Yuki' size='sm' />{/snippet}
    {#if section === 2}
      <Settings />
    {:else}
      {#if section === 0}
        <div class='mb-4 grid grid-cols-2 gap-3'>
          <MetricCard title={m.ui_tasks()} value={32} trend={12} trendTone='success' />
          <MetricCard title={m.ui_members()} value={rows.length} />
        </div>
      {/if}
      <div class='rounded-xl bg-base-100 p-4'>
        <h3 class='mb-3 font-semibold'>{m.ui_members()}</h3>
        <DataTable data={rows} keyField='id' columns={[
          {
            key: 'name',
            label: m.ui_name(),
            sortable: true,
          },
          {
            key: 'status',
            label: m.ui_status(),
          },
        ]}>
          {#snippet cell(item, key)}
            {#if key === 'name'}
              <div class='flex items-center gap-2'>
                <Avatar name={item.name} size='xs' />
                <span class='font-medium'>{item.name}</span>
              </div>
            {:else}
              <Badge variant='success' outline>{item.status}</Badge>
            {/if}
          {/snippet}
        </DataTable>
      </div>
    {/if}
  </WorkspaceLayout>
</SplitPane>
