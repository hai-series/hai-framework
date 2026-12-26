<script lang='ts'>
  import { CrudPage, ui } from '@h-ai/ui'
  import { desktopM as m } from '../lib/messages.svelte.js'
  import { users } from '../lib/users.js'

  const controller = ui.createCrudController(users, { syncUrl: false })
  const failure = $derived(controller.error
    ? ui.errorMessage(controller.error, m('users_failed'))
    : undefined)
  const sortableColumns = $derived(users.toTableColumns().filter(column => column.key !== 'id'))
</script>

<CrudPage crud={users} data={controller.data} nav={controller.nav} {sortableColumns}
          title={m('nav_users')} rowClickDetail={false} keepPreviousData={false}
          loading={controller.loading} loaded={controller.loaded} error={failure}
          onRetry={controller.reload} />
