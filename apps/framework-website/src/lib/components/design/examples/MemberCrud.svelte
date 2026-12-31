<script lang='ts'>
  import { CrudDeleteConfirm, CrudPage, IconButton, Switch, ui } from '@h-ai/ui'
  import { ui as toast } from '@h-ai/ui/toast'
  import { tick } from 'svelte'
  import * as m from '#lib/paraglide/messages.js'

  // 仅供演示。实际应用由服务端分配 ID，校验权限、字段和邮箱唯一性。
  let nextId = 1
  const members = ['Mina', 'Sam', 'Yuki'].map(name => ({
    id: String(nextId++),
    name,
    email: `${name.toLowerCase()}@example.com`,
  }))
  type Member = typeof members[number]
  let readOnly = $state(false)
  let target = $state<Member>()
  let confirming = $state(false)
  let deleting = $state(false)
  let heading: HTMLHeadingElement

  const crud = ui.defineCrud<Member>({
    name: 'team-members',
    label: m.ui_members(),
    searchable: true,
    searchPlaceholder: m.design_search_member(),
    defaultPageSize: 5,
    fields: [
      {
        id: 'name',
        label: m.ui_name(),
        type: 'text',
        validation: { required: true },
      },
      {
        id: 'email',
        label: m.design_email(),
        type: 'email',
        validation: {
          required: true,
          validate(value, draft) {
            const email = String(value).trim().toLowerCase()
            if (members.some(member => member.id !== draft.id && member.email === email))
              return m.design_duplicate_email()
          },
        },
      },
    ],
    api: {
      async list({ search, page, pageSize }) {
        const term = String(search ?? '').trim().toLowerCase()
        const matches = members.filter(member => [member.name, member.email].some(value => value.toLowerCase().includes(term)))
        const size = Number(pageSize)
        const current = Math.min(Number(page), Math.max(1, Math.ceil(matches.length / size)))
        return {
          items: matches.slice((current - 1) * size, current * size),
          total: matches.length,
          page: current,
          pageSize: size,
        }
      },
      async create(input) {
        const member = {
          id: String(nextId++),
          name: String(input.name).trim(),
          email: String(input.email).trim().toLowerCase(),
        }
        members.unshift(member)
        return member
      },
      async update(id, input) {
        const member = members.find(row => row.id === id)
        if (!member)
          throw new Error('Member not found')
        member.name = input.name?.trim() ?? member.name
        member.email = input.email?.trim().toLowerCase() ?? member.email
        return member
      },
      async remove(id) {
        const index = members.findIndex(row => row.id === id)
        if (index >= 0)
          members.splice(index, 1)
      },
    },
  })
  const controller = ui.createCrudController(crud, { syncUrl: false })

  async function remove() {
    if (!target || readOnly || deleting || !crud.api.remove)
      return false
    deleting = true
    try {
      await crud.api.remove(target.id)
      confirming = false
      target = undefined
      toast.notifySuccess(m.design_member_removed())
      await controller.nav.refresh?.()
      await tick()
      heading.focus({ preventScroll: true })
    }
    catch (error) {
      toast.notifyError(error, m.design_failed())
      return false
    }
    finally {
      deleting = false
    }
  }
</script>

<div class='flex max-h-[34rem] min-w-0 flex-col p-3 max-sm:max-h-[50rem]'>
  <CrudPage {crud} data={controller.data} nav={controller.nav}
            loaded={controller.loaded} loading={controller.loading} error={controller.error} onRetry={controller.reload}
            permissions={{ create: !readOnly, update: !readOnly }} form={{ errorDisplay: 'inline' }}
            showHeader={false} showDelete={false} responsiveCards tablePreferencesKey=''>
    {#snippet toolbarLeading()}
      <div class='flex flex-wrap items-center gap-x-4 gap-y-1'>
        <h3 class='font-semibold' tabindex='-1' bind:this={heading}>{m.ui_members()}</h3>
        <Switch label={m.design_read_only()} bind:checked={readOnly} />
      </div>
    {/snippet}
    {#snippet listItemActions(item)}
      {#if !readOnly}
        <IconButton variant='ghost' size='sm' class='text-error max-sm:min-h-11 max-sm:min-w-11' tooltip={m.design_delete()} onclick={(event) => {
          event.stopPropagation()
          target = members.find(member => member.id === item.id)
          confirming = !!target
        }}>
          <span class='icon-[tabler--trash] size-4' aria-hidden='true'></span>
        </IconButton>
      {/if}
    {/snippet}
  </CrudPage>
</div>

<!-- 默认通用确认框不显示对象。把姓名、邮箱与后果放到同一次确认中。 -->
<CrudDeleteConfirm bind:open={confirming} loading={deleting}
                   title={`${m.design_delete()} · ${target?.name ?? ''}`}
                   message={`${target?.email ?? ''}\n${m.design_delete_impact()}`} onconfirm={remove} />
