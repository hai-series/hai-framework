<script lang='ts'>
  import { CrudPage, ui } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const items = [
    {
      id: '1',
      name: 'Mina',
      email: 'mina@example.com',
      staffNo: 'HA-0138',
    },
    {
      id: '2',
      name: 'Sam',
      email: 'sam@example.com',
      staffNo: 'HA-0216',
    },
  ]
  const data = {
    items,
    total: items.length,
    page: 1,
    pageSize: 10,
  }
  const crud = ui.defineCrud({
    name: 'member-cards-counterexample',
    label: m.ui_members(),
    searchable: false,
    fields: [
      {
        id: 'name',
        label: m.ui_name(),
        type: 'text',
      },
      {
        id: 'email',
        label: m.design_email(),
        type: 'email',
      },
      {
        id: 'staffNo',
        label: m.design_card_number(),
        type: 'text',
        inList: false,
      },
    ],
    api: {
      list: async () => data,
    },
  })
</script>

<div class='flex min-w-0 flex-col p-3'>
  <CrudPage {crud} {data} responsiveCards tablePreferencesKey='' pagination={{ showSizeChanger: false }} />
</div>
