<script lang='ts'>
  import { Badge, Button, MasterDetail, Textarea } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const reviews = $state([
    {
      id: 'R-41',
      title: m.ui_design(),
      body: m.ui_design_text(),
      draft: '',
      saved: '',
    },
    {
      id: 'R-42',
      title: m.ui_release(),
      body: m.ui_release_text(),
      draft: '',
      saved: '',
    },
  ])
  let selectedId = $state('')
  let active = $state(false)
  const current = $derived(reviews.find(row => row.id === selectedId) ?? reviews[0])
</script>

<MasterDetail bind:active class='h-[25rem]'>
  {#snippet list()}
    <div class='grid gap-1 p-2'>
      {#each reviews as row (row.id)}
        <button type='button' class={[
          'grid gap-2 rounded-lg p-3 text-start hover:bg-base-200',
          { 'bg-base-200': row.id === selectedId },
        ]} aria-current={row.id === selectedId}
                onclick={() => {
                  selectedId = row.id
                  active = true
                }}>
          <b>{row.id} · {row.title}</b>
          {#if row.draft !== row.saved}
            <Badge>{m.design_unsaved()}</Badge>
          {:else if row.saved}
            <Badge>{m.design_review_done()}</Badge>
          {/if}
        </button>
      {/each}
    </div>
  {/snippet}
  {#snippet detail()}
    <div class='grid gap-3 p-4'>
      <h3 class='font-semibold'>{current.id} · {current.title}</h3>
      <p>{current.body}</p>
      <label class='grid gap-1'>{m.design_note()}<Textarea bind:value={current.draft} /></label>
      <Button variant='primary' disabled={!current.draft.trim() || current.saved === current.draft}
              onclick={() => current.saved = current.draft}>{m.design_save_note()}</Button>
      {#if current.saved === current.draft && current.saved}<p role='status'>{m.design_review_done()} · {current.id}</p>{/if}
    </div>
  {/snippet}
</MasterDetail>
