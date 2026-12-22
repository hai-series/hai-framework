<script lang='ts'>
  import { Tabs } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'
  import ReviewDirectory from './ReviewDirectory.svelte'
  import ReviewQueue from './ReviewQueue.svelte'
  import ReviewRun from './ReviewRun.svelte'
</script>

<section data-testid='review-patterns' class='min-w-0 rounded-box border border-base-content/10 bg-base-100 p-3 sm:p-6'>
  <h2 class='mb-4 flex items-center gap-2 text-lg font-semibold'>
    <span class='icon-[tabler--clipboard-check] size-5 text-primary' aria-hidden='true'></span>
    {m.gallery_review_title()}
  </h2>
  <Tabs lazy active='queue' size='sm' items={[
    {
      key: 'queue',
      label: m.gallery_review_queue(),
    },
    {
      key: 'directory',
      label: m.gallery_review_directory(),
    },
    {
      key: 'run',
      label: m.gallery_review_run(),
    },
  ]}>
    {#snippet children({ active, isActivated })}
      <div hidden={active !== 'queue'}><ReviewQueue /></div>
      {#if isActivated('directory')}
        <div hidden={active !== 'directory'}><ReviewDirectory /></div>
      {/if}
      {#if isActivated('run')}
        <div hidden={active !== 'run'}><ReviewRun /></div>
      {/if}
    {/snippet}
  </Tabs>
</section>
