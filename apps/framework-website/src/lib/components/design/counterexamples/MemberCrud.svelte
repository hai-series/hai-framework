<script lang='ts'>
  import { CrudPage, ui } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const members = ['Mina', 'Sam', 'Yuki'].map(name => ({ name, email: `${name.toLowerCase()}@example.com` }))
  const crud = ui.defineCrud({
    name: 'unstable-keys',
    label: m.ui_members(),
    searchable: true,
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
    ],
    api: {
      async list({ search }) {
        const term = String(search ?? '').trim().toLowerCase()
        // 反例故意把筛选后的行号当成原列表下标。
        const items = members.filter(row => row.name.toLowerCase().includes(term)).map((row, id) => ({ ...row, id }))
        return {
          items,
          total: items.length,
          page: 1,
          pageSize: 10,
        }
      },
      async create(input) {
        const member = {
          name: String(input.name),
          email: String(input.email),
        }
        members.push(member)
        return { ...member, id: members.length - 1 }
      },
      async update(id, input) {
        const member = members[Number(id)]
        member.name = String(input.name)
        member.email = String(input.email)
        return {
          ...member,
          id: Number(id),
        }
      },
      async remove(id) {
        members.splice(Number(id), 1)
      },
    },
  })
  const controller = ui.createCrudController(crud, { syncUrl: false })
</script>

<div class='flex max-h-[34rem] flex-col p-3'>
  <CrudPage {crud} data={controller.data} nav={controller.nav} tablePreferencesKey='' />
</div>
