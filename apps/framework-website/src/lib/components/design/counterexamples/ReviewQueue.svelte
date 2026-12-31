<script lang='ts'>
  import { MasterDetail, Textarea } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let active = $state(false)
  let selected = $state('')
  let draft = $state('')
</script>

<MasterDetail bind:active class='h-[18rem]'>
  {#snippet list()}
    {#each ['R-41', 'R-42'] as id (id)}
      <button class='btn btn-ghost w-full' type='button' onclick={() => {
        selected = id
        active = true
      }}>{id}</button>
    {/each}
  {/snippet}
  {#snippet detail()}
    <div class='grid gap-3 p-4'>
      <b>{selected}</b>
      <label>{m.design_note()}<Textarea bind:value={draft} /></label>
    </div>
  {/snippet}
</MasterDetail>
