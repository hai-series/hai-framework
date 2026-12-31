<script lang='ts'>
  import { CrudPage, Switch, ui } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const summary = [
    'name',
    'email',
    'team',
    'role',
    'status',
  ] as const
  let showAll = $state(false)
  const items = [
    {
      id: '1',
      name: 'Mina',
      email: 'mina@example.com',
      staffNo: 'HA-0138',
      team: m.design_card_design_team(),
      role: m.design_card_designer(),
      status: m.ui_active(),
      office: m.design_card_shanghai(),
      manager: 'Lin',
      project: m.design_card_workspace(),
      joined: '2023-04-17',
      zone: 'UTC+08:00',
      login: '2026-12-29 16:45',
      created: '2023-04-17 09:00',
      updated: '2026-12-30 10:00',
    },
    {
      id: '2',
      name: 'Sam',
      email: 'sam@example.com',
      staffNo: 'HA-0216',
      team: m.design_card_platform_team(),
      role: m.design_card_engineer(),
      status: m.design_dormant(),
      office: m.design_card_hangzhou(),
      manager: 'Yuki',
      project: m.design_card_library(),
      joined: '2024-08-05',
      zone: 'UTC+08:00',
      login: '2026-11-12 09:18',
      created: '2024-08-05 10:00',
      updated: '2026-12-15 15:20',
    },
  ]
  const data = {
    items,
    total: items.length,
    page: 1,
    pageSize: 10,
  }
  const crud = ui.defineCrud({
    name: 'member-cards',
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
      },
      {
        id: 'team',
        label: m.design_card_department(),
        type: 'text',
      },
      {
        id: 'role',
        label: m.design_card_job(),
        type: 'text',
      },
      {
        id: 'status',
        label: m.ui_status(),
        type: 'text',
      },
      {
        id: 'office',
        label: m.design_card_office(),
        type: 'text',
      },
      {
        id: 'manager',
        label: m.design_card_manager(),
        type: 'text',
      },
      {
        id: 'project',
        label: m.design_card_project(),
        type: 'text',
      },
      {
        id: 'joined',
        label: m.design_card_joined(),
        type: 'date',
      },
      {
        id: 'zone',
        label: m.design_card_zone(),
        type: 'text',
      },
      {
        id: 'login',
        label: m.design_card_login(),
        type: 'text',
      },
      {
        id: 'created',
        label: m.ui_crud_created(),
        type: 'text',
      },
      {
        id: 'updated',
        label: m.ui_crud_updated(),
        type: 'text',
      },
    ],
    api: {
      list: async () => data,
    },
  })
</script>

<div class='flex min-w-0 flex-col p-3'>
  <CrudPage {crud} {data} responsiveCards cardFields={showAll ? undefined : summary}
            tablePreferencesKey='' showHeader={false} pagination={{ showSizeChanger: false }}>
    {#snippet toolbarLeading()}
      <div class='flex flex-wrap items-center gap-x-4 gap-y-1'>
        <h3 class='font-semibold'>{m.ui_members()}</h3>
        <Switch label={m.design_card_all()} bind:checked={showAll} />
      </div>
    {/snippet}
  </CrudPage>
</div>
