<script lang='ts'>
  import { Badge, Button, DataTable, Dropdown, MasterDetail, MetricCard, Pagination, TableToolbar, Timeline, ui } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const pageSize = 6
  let width = $state(0)
  const compact = $derived(width > 0 && width < 540)
  const phases = ['pending', 'active', 'archived'] as const
  type Phase = typeof phases[number]
  const labels = $derived({
    pending: m.gallery_review_pending(),
    active: m.gallery_review_active(),
    archived: m.gallery_review_archived(),
  })
  const titles = $derived([
    m.gallery_review_issue1(),
    m.gallery_review_issue2(),
    m.gallery_review_issue3(),
    m.gallery_review_issue4(),
    m.gallery_review_issue5(),
    m.gallery_review_issue6(),
    m.gallery_review_issue7(),
    m.gallery_review_issue8(),
    m.gallery_review_issue9(),
    m.gallery_review_issue10(),
    m.gallery_review_issue11(),
  ])
  const modules = $derived([
    m.gallery_review_approval(),
    m.gallery_review_checkout(),
    m.gallery_review_shipping(),
    m.gallery_review_profile(),
    m.gallery_review_return(),
    m.gallery_review_notice(),
    m.gallery_review_checkout(),
    m.gallery_review_approval(),
    m.gallery_review_profile(),
    m.gallery_review_checkout(),
    m.gallery_review_shipping(),
  ])
  const files = [
    'refund',
    'submit',
    'tracking',
    'mask',
    'returns',
    'notify',
    'discount',
    'history',
    'address',
    'freight',
    'retry',
  ]
  let started = $state<string[]>([])
  let selected = $state<(number | string)[]>([])
  let current = $state('')
  let page = $state(1)
  let scope = $state<Phase>()
  let query = $state('')
  let sortKey = $state('id')
  let sortDir = $state<'asc' | 'desc'>('asc')
  const rows = $derived(titles.map((title, index) => {
    const id = `ISS-${108 + index}`
    const status: Phase = index >= 9
      ? 'archived'
      : index >= 7 || started.includes(id)
      ? 'active'
      : 'pending'
    return {
      id,
      title,
      module: modules[index]!,
      status,
      path: `src/${files[index]}.ts#L${12 + index * 3}`,
    }
  }))
  const filtered = $derived(rows.filter(row => (!scope || row.status === scope)
    && [row.id, row.title, row.module].some(value => value.toLowerCase().includes(query.toLowerCase())))
    .sort((a, b) => {
      const key = sortKey === 'module' || sortKey === 'status'
        ? sortKey
        : 'id'
      return a[key].localeCompare(b[key]) * (sortDir === 'asc'
        ? 1
        : -1)
    }))
  const visible = $derived(filtered.slice((page - 1) * pageSize, page * pageSize))
  const inScope = $derived(filtered.filter(row => selected.includes(row.id)))
  const canStart = $derived(rows.every(row => !selected.includes(row.id) || row.status === 'pending'))
  const finding = $derived(filtered.find(row => row.id === current))

  function filter(nextScope: Phase | undefined, value = query) {
    scope = nextScope
    query = value.trim()
    page = 1
    if (!finding)
      current = ''
  }

  function start() {
    if (!canStart)
      return
    started = [
      ...started,
      ...selected.map(String),
    ]
    selected = []
    if (!finding)
      current = ''
    page = Math.min(page, Math.max(1, Math.ceil(filtered.length / pageSize)))
  }

  function exportRows(key: string) {
    const contents = JSON.stringify(key === 'selected'
      ? inScope
      : filtered, null, 2)
    const anchor = document.createElement('a')
    anchor.href = URL.createObjectURL(new Blob([contents], { type: 'application/json' }))
    anchor.download = `findings-${key}.json`
    anchor.click()
    setTimeout(() => URL.revokeObjectURL(anchor.href), 1000)
  }

  async function copyPath(path: string) {
    try {
      await navigator.clipboard.writeText(path)
      ui.toast.success(m.gallery_review_copied())
    }
    catch {
      ui.toast.info(m.gallery_review_copy_failed())
    }
  }
</script>

{#snippet status(value: Phase)}
  <Badge size='sm' variant={value === 'pending'
    ? 'warning'
    : value === 'active'
    ? 'info'
    : 'default'} outline>{labels[value]}</Badge>
{/snippet}

<div bind:clientWidth={width} data-testid='review-queue' class='min-w-0 space-y-4'>
  <div class='grid grid-cols-3 gap-2 max-sm:[&_.card-body]:p-2 max-sm:[&_h2]:text-xs sm:gap-4'>
    {#each phases as phase (phase)}
      <MetricCard title={labels[phase]} value={rows.filter(row => row.status === phase).length}
                  class={scope === phase
                    ? 'border-primary/60 bg-primary/5'
                    : 'border-base-content/10'}>
        {#snippet actions()}
          <button type='button' class='btn btn-ghost btn-xs btn-square text-primary max-sm:absolute max-sm:right-1 max-sm:bottom-3'
                  aria-label={m.gallery_review_scope({ status: labels[phase] })} aria-pressed={scope === phase}
                  onclick={() => filter(scope === phase
                    ? undefined
                    : phase)}>
            <span class='icon-[tabler--arrow-up-right] size-4' aria-hidden='true'></span>
          </button>
        {/snippet}
      </MetricCard>
    {/each}
  </div>

  <TableToolbar searchPlaceholder={m.gallery_review_queue_hint()} resultCount={filtered.length}
                onsearch={value => filter(scope, value)} onclearfilters={() => filter(undefined, '')}
                selectedCount={selected.length} onclearselection={() => selected = []}>
    {#snippet leading()}
      {#if finding}
        <Button size='sm' variant='ghost' onclick={() => current = ''}>
          <span class='icon-[tabler--arrow-left] size-4' aria-hidden='true'></span>{m.gallery_review_back()}
        </Button>
      {:else}
        <h3 class='font-semibold'>{m.gallery_review_all()}</h3>
      {/if}
    {/snippet}
    <Dropdown align='end' triggerClass='btn btn-outline btn-sm' onselect={exportRows}
              items={[
                {
                  key: 'all',
                  label: m.gallery_review_export_all(),
                  suffix: String(filtered.length),
                  disabled: !filtered.length,
                },
                {
                  key: 'selected',
                  label: m.gallery_review_export_selected(),
                  suffix: String(inScope.length),
                  disabled: !inScope.length,
                },
              ]}>
      <span class='icon-[tabler--download] size-4' aria-hidden='true'></span>{m.gallery_review_export()}
    </Dropdown>
    {#snippet filterSummary()}
      {#if scope}
        <button type='button' class='btn btn-xs btn-soft btn-primary' aria-label={m.gallery_review_remove()} onclick={() => filter(undefined)}>
          {m.gallery_review_source()} · {labels[scope]} <span class='icon-[tabler--x] size-3' aria-hidden='true'></span>
        </button>
      {/if}
      {#if query}<Badge size='sm' outline>{query}</Badge>{/if}
    {/snippet}
    {#snippet batchActions()}
      {#if !canStart}<span class='text-xs text-base-content/75'>{m.gallery_review_limits()}</span>{/if}
      <Button variant='primary' size='sm' disabled={!canStart} onclick={start}>{m.gallery_review_move()}</Button>
    {/snippet}
  </TableToolbar>
  {#if finding}
    <MasterDetail active class='h-96' onback={() => current = ''}>
      {#snippet list()}
        <div class='space-y-1 p-2'>
          {#each filtered as row (row.id)}
            <button type='button' class='block w-full rounded-field px-3 py-2 text-left text-sm hover:bg-base-200 aria-current:bg-primary/10'
                    aria-current={current === row.id
                      ? 'true'
                      : undefined} onclick={() => current = row.id}>
              <span class='mb-1 flex flex-wrap items-center justify-between gap-1'>
                <span class='font-mono text-xs text-base-content/70'>{row.id}</span>{@render status(row.status)}
              </span>
              {row.title}
            </button>
          {/each}
        </div>
      {/snippet}
      {#snippet detail()}
        {#if finding}
          <div class='space-y-4 p-4 sm:p-6'>
            <div class='flex flex-wrap items-center gap-3 text-sm text-base-content/70'>
              {finding.id} · {finding.module} {@render status(finding.status)}
            </div>
            <h3 class='text-lg font-semibold'>{finding.title}</h3>
            <div class='flex flex-wrap items-center gap-2 rounded-field bg-base-200/60 p-3 text-sm'>
              <span>{m.gallery_review_evidence()}</span><code class='wrap-anywhere text-primary'>{finding.path}</code>
              <Button size='xs' variant='ghost' class='ml-auto' onclick={() => finding && copyPath(finding.path)}>{m.gallery_review_copy()}</Button>
            </div>
            <h4 class='font-medium'>{m.gallery_review_history()}</h4>
            <Timeline compact items={[
              {
                id: 'raised',
                time: '09:16',
                title: m.gallery_review_raised(),
                completed: true,
              },
              {
                id: 'triaged',
                time: '09:20',
                title: m.gallery_review_triaged(),
                completed: true,
              },
            ]} />
          </div>
        {/if}
      {/snippet}
    </MasterDetail>
  {:else}
    <!-- hai-allow CRUD001 -- 同一组示例数据切换 MasterDetail、选择队列和卡片，需展示 DataTable 的独立选择能力 -->
    <DataTable data={visible} class={compact ? '[&_td>div]:max-w-full!' : ''} keyField='id' selection='multiple' bind:selectedKeys={selected}
               isRowSelectable={row => row.status !== 'archived'}
               {sortKey} {sortDir} onsort={(key, dir) => {
                 sortKey = key
                 sortDir = dir
                 page = 1
               }}
               onrowclick={row => current = row.id}
               columns={[
                 {
                   key: 'id',
                   label: m.gallery_review_title_col(),
                   sortable: true,
                 },
                 ...compact
                   ? []
                   : [
                     {
                       key: 'module',
                       label: m.gallery_review_module(),
                       sortable: true,
                     },
                     {
                       key: 'status',
                       label: m.gallery_review_state(),
                       sortable: true,
                     },
                   ],
               ]}>
      {#snippet cell(row, key)}
        {#if key === 'id'}
          <span class='block font-medium'>{row.title}</span>
          <span class='flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-base-content/70'>
            <span class='font-mono'>{row.id}</span>
            {#if compact}{row.module} {@render status(row.status)}{/if}
          </span>
        {:else if key === 'status'}
          {@render status(row.status)}
        {:else}
          {row.module}
        {/if}
      {/snippet}
    </DataTable>
    <Pagination bind:page total={filtered.length} {pageSize} showTotal={false} showFirstLast={false} size='sm' />
  {/if}
</div>
