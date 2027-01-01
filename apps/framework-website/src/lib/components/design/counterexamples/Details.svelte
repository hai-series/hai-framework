<script lang='ts'>
  import { Avatar, Button, Drawer, Input } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const names = ['Lin', 'Mina', 'Sam', 'Yuki']
  let selected = $state('')
  let search = $state('')
  let open = $state(false)
</script>

<div class='grid gap-3 p-4'>
  <label>{m.design_search()}<Input bind:value={search} /></label>
  {#each names.filter(name => name.toLowerCase().includes(search.toLowerCase())) as name (name)}
    <div class={[
      'flex flex-wrap items-center gap-3',
      { 'bg-base-200': selected === name },
    ]}>
      <Avatar {name} size='sm' />{name}
      <Button class='ms-auto' size='sm' onclick={() => {
        selected = name
        open = true
      }}>{m.design_details()}</Button>
    </div>
  {/each}
</div>
<Drawer bind:open title={selected} onclose={() => {
  selected = ''
  search = ''
}}>
  <p>{selected.toLowerCase()}@example.com</p>
</Drawer>
