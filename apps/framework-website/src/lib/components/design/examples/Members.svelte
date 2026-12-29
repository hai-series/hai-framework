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
      <div class='flex flex-wrap items-center justify-between gap-2 p-3'>
        {#if openDetail}
          <button type='button' class='link' onclick={openDetail}>{member.name}</button>
        {:else}
          <span>{member.name}</span>
        {/if}
        <Badge>{member.status}</Badge>
        {@render actions()}
      </div>
    {/snippet}
  </CrudPage>
</div>
