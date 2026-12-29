<script lang='ts'>
  import { Badge, TableToolbar } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let draft = $state<Record<string, unknown>>({})
  let applied = $state('')
</script>

<div class='p-4'>
  <TableToolbar searchable={false} expanded bind:filterValues={draft}
                filterFields={[
                  {
                    id: 'date',
                    label: m.design_date(),
                    type: 'date',
                  },
                  {
                    id: 'name',
                    label: m.ui_name(),
                    type: 'text',
                  },
                ]}
                onsearch={() => applied = [draft.date, draft.name].filter(Boolean).join(' · ')}
                onclearfilters={() => {
                  draft = {}
                  applied = ''
                }}>
    {#snippet filterSummary()}
      <Badge>{m.design_applied()} · {applied || m.design_all()}</Badge>
    {/snippet}
  </TableToolbar>
</div>
