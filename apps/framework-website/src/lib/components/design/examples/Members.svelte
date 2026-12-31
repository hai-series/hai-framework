<script lang='ts'>
  import { Badge, CrudPage, ui } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const states = [
    m.ui_active(),
    m.design_dormant(),
  ]
  const options = states.map(value => ({ value, label: value }))
  const members = Array.from({ length: 21 }, (_, id) => ({
    id,
    name: `${['Lin', 'Lin', 'Yuki', 'Mina'][id % 4]} ${id + 1}`,
    status: states[id % 2],
  }))
  const crud = ui.defineCrud<typeof members[number]>({
    name: 'members',
    searchable: true,
    defaultPageSize: 5,
    label: m.ui_members(),
    fields: [
      {
        id: 'name',
        label: m.ui_name(),
        type: 'text',
      },
      {
        id: 'status',
        label: m.ui_status(),
        type: 'select',
        filterable: true,
        options,
      },
    ],
    api: {
      async list({ search, status, page, pageSize }) {
        const term = String(search ?? '').trim().toLowerCase()
        const items = members.filter(row => (!status || row.status === status) && row.name.toLowerCase().includes(term))
        const offset = (Number(page) - 1) * Number(pageSize)
        return {
          items: items.slice(offset, offset + Number(pageSize)),
          total: items.length,
          page: Number(page),
          pageSize: Number(pageSize),
        }
      },
    },
  })
  const controller = ui.createCrudController(crud, { syncUrl: false })
  const quickFilter = {
    key: 'status',
    label: m.ui_status(),
    options: [
      {
        label: m.design_all(),
        value: '',
      },
      ...options,
    ],
  }
</script>

<div class='flex h-[32rem] flex-col p-3'>
  <CrudPage {crud} data={controller.data} nav={controller.nav} {quickFilter} responsiveCards tablePreferencesKey=''
            loaded={controller.loaded} loading={controller.loading} error={controller.error} onRetry={controller.reload}>
    {#snippet card(member, actions, openDetail)}
      <article class='flex min-w-0 flex-wrap items-center gap-2 rounded-lg border border-base-content/15 px-4 py-3'>
        {#if openDetail}
          <button type='button' class='min-w-0 flex-1 text-start font-semibold wrap-anywhere hover:underline' onclick={openDetail}>{member.name}</button>
        {:else}
          <span class='min-w-0 flex-1 font-semibold wrap-anywhere'>{member.name}</span>
        {/if}
        <Badge size='sm' variant='ghost'>{member.status}</Badge>
        {@render actions()}
      </article>
    {/snippet}
  </CrudPage>
</div>
