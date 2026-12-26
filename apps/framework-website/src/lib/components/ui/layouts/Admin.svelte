<script lang='ts'>
  import { Avatar, Badge, BareButton, Button, CrudPage, Drawer, MetricCard, SplitPane, ui, WorkspaceLayout } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'
  import Settings from './Settings.svelte'

  const sections = [
    m.ui_overview(),
    m.ui_members(),
    m.ui_settings(),
  ]
  const icons = ['icon-[tabler--layout-dashboard]', 'icon-[tabler--users]', 'icon-[tabler--settings]']
  const panels = [
    {
      id: 'account',
      label: m.ui_account(),
    },
    {
      id: 'theme',
      label: m.ui_theme(),
    },
    {
      id: 'alerts',
      label: m.ui_notice(),
    },
  ]
  let width = $state(0)
  let drawer = $state(false)
  let section = $state(2)
  let panel = $state('account')
  const wide = $derived(width >= 700)
  const title = $derived(section === 2
    ? panels.find(item => item.id === panel)?.label
    : sections[section])
  const rows = ['Yuki', 'Mina', 'Lin', 'Sam'].map((name, id) => ({
    id,
    name,
    status: m.ui_active(),
  }))
  const members = ui.defineCrud({
    name: 'members',
    label: m.ui_members,
    fields: [
      { id: 'name', label: m.ui_name, type: 'text' },
      { id: 'status', label: m.ui_status, type: 'text' },
    ],
    api: {
      async list({ search, page, pageSize }) {
        const term = String(search ?? '').trim().toLowerCase()
        const items = rows.filter(row => row.name.toLowerCase().includes(term))
        return {
          items,
          total: items.length,
          page: Number(page),
          pageSize: Number(pageSize),
        }
      },
    },
  })
  const controller = ui.createCrudController(members, { syncUrl: false })
  $effect(() => {
    if (wide)
      drawer = false
  })
</script>

{#snippet options()}
  <nav class='flex min-h-0 flex-col gap-1 overflow-auto p-2' aria-label={m.ui_settings()}>
    {#each panels as item (item.id)}
      <Button variant='ghost' class='min-h-11 justify-start {panel === item.id
        ? 'bg-primary/10 text-primary'
        : ''}' onclick={() => {
        section = 2
        panel = item.id
        drawer = false
      }}>{item.label}</Button>
    {/each}
  </nav>
{/snippet}

{#snippet navigation()}
  <div class='flex h-full min-h-0 flex-col overflow-auto bg-base-100' data-testid='layout-primary'>
    <nav class='flex flex-col gap-1 p-2' aria-label={m.ui_admin()}>
      {#each sections as label, index (label)}
        <Button variant='ghost' class='min-h-11 justify-start {section === index
          ? 'bg-primary/10 text-primary'
          : ''}' onclick={() => {
          section = index
          drawer = false
        }}>
          <span class='{icons[index]} size-4'></span>{label}
        </Button>
      {/each}
    </nav>
    {#if !wide}<div class='pl-5'>{@render options()}</div>{/if}
  </div>
{/snippet}

{#snippet secondary()}
  <aside class='h-full overflow-auto bg-base-100' data-testid='layout-secondary'>
    {@render options()}
  </aside>
{/snippet}

<div class='flex h-[31rem] min-w-0' bind:clientWidth={width}>
  <SplitPane handlePosition='hidden' class='flex-1' first={wide ? navigation : undefined} width={162} minFirst={128} minSecond={460} breakpoint={0}>
    <SplitPane handlePosition='hidden' class='flex-1' first={wide && section === 2
      ? secondary
      : undefined} width={144} minFirst={112} minSecond={288} breakpoint={0}>
      <WorkspaceLayout {title} class='bg-base-100' data-testid='layout-content'>
        {#snippet leading()}
          {#if !wide}
            <BareButton class='min-h-11 min-w-11' ariaLabel={m.ui_open_sheet()} ariaExpanded={drawer} onclick={() => drawer = true}>
              <span class='icon-[tabler--menu-2] size-5'></span>
            </BareButton>
          {/if}
        {/snippet}
        {#snippet actions()}<Avatar name='Yuki' size='sm' />{/snippet}
        {#if section === 2}
          <Settings {panel} />
        {:else if section === 0}
          <div class='grid grid-cols-2 gap-3'>
            <MetricCard title={m.ui_tasks()} value={32} trend={12} trendTone='success' />
            <MetricCard title={m.ui_members()} value={rows.length} />
          </div>
        {:else}
          <CrudPage crud={members} data={controller.data} nav={controller.nav} showHeader={false}
                    loading={controller.loading} loaded={controller.loaded} error={controller.error} onRetry={controller.reload} rowClickDetail={false}>
            {#snippet tableCell(row, key)}
              {#if key === 'name'}{row.name}
              {:else}<Badge variant='success' outline>{row.status}</Badge>{/if}
            {/snippet}
          </CrudPage>
        {/if}
      </WorkspaceLayout>
    </SplitPane>
  </SplitPane>
</div>
{#if !wide && drawer}
  <Drawer open title={m.ui_admin()} position='left' width='min(18rem, 90vw)' onclose={() => drawer = false}>
    {@render navigation()}
  </Drawer>
{/if}
