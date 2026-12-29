<script lang='ts'>
  import { CrudPage, ui } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const rows = [
    m.design_lee(),
    m.design_park(),
  ].flatMap(name => [1, 2].map(id => ({ id: `${name}-${id}`, name: `${name} · 0${id}` })))
  const crud = ui.defineCrud<typeof rows[number]>({
    name: 'directory',
    label: m.ui_members(),
    searchable: true,
    fields: [
      {
        id: 'name',
        label: m.ui_name(),
        type: 'text',
      },
    ],
    api: {
      async list({ search, sortBy, sortDirection, page, pageSize }) {
        const term = String(search ?? '').trim().toLowerCase()
        const result = rows.filter(row => row.name.toLowerCase().includes(term))
        if (sortBy === 'name') {
          const direction = sortDirection === 'desc'
            ? -1
            : 1
          result.sort((a, b) => direction * a.name.localeCompare(b.name))
        }
        const start = (Number(page) - 1) * Number(pageSize)
        return {
          items: result.slice(start, start + Number(pageSize)),
          total: result.length,
          page: Number(page),
          pageSize: Number(pageSize),
        }
      },
    },
  })
  const controller = ui.createCrudController(crud, { syncUrl: false })
</script>

<div class='flex h-[28rem] flex-col gap-3 p-3'>
  <p role='status'>{m.design_applied()} · {controller.data.filters.search || m.design_all()}</p>
  <CrudPage {crud} data={controller.data} nav={controller.nav} tablePreferencesKey=''
            sortableColumns={[
              {
                key: 'name',
                label: m.ui_name(),
              },
            ]}
            loaded={controller.loaded} loading={controller.loading} error={controller.error} onRetry={controller.reload} />
</div>
