<script lang='ts'>
  import { Button, DataTable, Input } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let draft = $state(m.design_lee())
  let applied = $state(m.design_lee())
  let direction = $state<'asc' | 'desc'>('asc')
  const people = [
    m.design_lee(),
    m.design_park(),
  ].flatMap(name => [1, 2].map(id => ({ name: `${name} · 0${id}` })))
  const rows = $derived(people.filter(row => row.name.includes(applied)).sort((a, b) => a.name.localeCompare(b.name) * (direction === 'asc'
    ? 1
    : -1)))
</script>

<div class='grid gap-3 p-4'>
  <form class='flex items-end gap-2' onsubmit={(e) => {
    e.preventDefault()
    applied = draft
  }}>
    <label class='min-w-0'>{m.ui_name()}<Input bind:value={draft} /></label>
    <Button type='submit'>{m.design_search()}</Button>
  </form>
  <p role='status'>{m.design_applied()} · {applied}</p>
  <DataTable data={rows} keyField='name' columns={[
    {
      key: 'name',
      label: m.ui_name(),
      sortable: true,
    },
  ]}
             sortKey='name' sortDir={direction} onsort={(_, next) => {
               applied = draft
               direction = next
             }} />
</div>
