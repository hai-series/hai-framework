<script lang='ts'>
  import { Avatar, Button, Drawer, Input } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const people = ['Lin', 'Mina', 'Sam', 'Yuki']
  let query = $state('')
  const results = $derived(people.filter(name => name.toLowerCase().includes(query.trim().toLowerCase())))
  let selected = $state('')
  let open = $state(false)
</script>

<label class='grid gap-2 p-4'>{m.design_search()}<Input type='search' bind:value={query} /></label>
<div class='max-h-56 divide-y divide-base-300 overflow-auto px-4'>
  {#each results as person (person)}
    <div class={[
      'flex flex-wrap items-center gap-3 py-3',
      { 'bg-base-200': selected === person },
    ]}>
      <Avatar name={person} size='sm' />
      <b class='me-auto'>{person}</b>
      <Button variant='outline' size='sm' onclick={() => {
        selected = person
        open = true
      }}>{m.design_details()}</Button>
    </div>
  {/each}
</div>
<Drawer bind:open title={selected}>
  <p>{selected.toLowerCase()}@example.com</p>
  {#snippet footer()}<Button onclick={() => open = false}>{m.ui_back()}</Button>{/snippet}
</Drawer>
