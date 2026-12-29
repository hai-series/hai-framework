<script lang='ts'>
  import { Button, PageLayout } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let more = $state(false)
</script>

<PageLayout class='min-h-0'>
  {#snippet header()}<div class='border-b border-base-300 p-4 font-semibold'>{m.ui_title()}</div>{/snippet}
  <div class='@container'>
    <div class='grid items-center gap-6 bg-primary p-6 text-primary-content @min-[32rem]:grid-cols-[1fr_9rem] @min-[32rem]:p-8'>
      <div class='grid gap-4'>
        <h3 class='text-3xl font-semibold'>{m.ui_design()}</h3>
        <p class='max-w-prose'>{m.ui_design_text()}</p>
        <div><Button onclick={() => more = !more}>{more
          ? m.ui_back()
          : m.design_details()}</Button></div>
      </div>
      <div aria-hidden='true' class='hidden aspect-square -rotate-6 grid-cols-3 gap-2 rounded-box bg-primary-content/15 p-3 @min-[32rem]:grid'>
        <span class='col-span-3 rounded-field bg-primary-content/80'></span>
        <span class='row-span-2 rounded-field bg-primary-content/60'></span>
        <span class='col-span-2 row-span-2 rounded-field bg-primary-content'></span>
      </div>
    </div>
  </div>
  {#if more}
    <div class='p-5' role='status'><b>{m.ui_release()}</b><p>{m.ui_release_text()}</p></div>
  {/if}
</PageLayout>
