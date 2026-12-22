<script lang='ts'>
  import type { LogEntry, StepItem } from '@h-ai/ui'
  import { Button, LogViewer, Steps } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let selected = $state(0)
  let failed = $state(false)
  let width = $state(0)
  const items: StepItem[] = $derived([
    {
      title: m.gallery_review_stage1(),
      status: 'completed',
    },
    {
      title: m.gallery_review_stage2(),
      status: 'completed',
    },
    {
      title: m.gallery_review_stage3(),
      status: 'current',
    },
    {
      title: m.gallery_review_stage4(),
      status: 'pending',
    },
    {
      title: m.gallery_review_stage5(),
      status: 'pending',
      disabled: true,
    },
  ])
  const groups: LogEntry[][] = $derived([
    [
      {
        id: '1',
        source: 'runner-01',
        time: '09:12:08',
        level: 'info',
        message: m.gallery_review_log1(),
      },
      {
        id: '2',
        source: 'git',
        time: '09:12:09',
        level: 'warning',
        message: m.gallery_review_log2(),
      },
      {
        id: '3',
        source: 'git',
        time: '09:12:39',
        level: 'error',
        message: m.gallery_review_log3(),
        attempt: 1,
      },
      {
        id: '4',
        source: 'git',
        time: '09:12:44',
        level: 'info',
        message: m.gallery_review_log4(),
        attempt: 2,
      },
      {
        id: '5',
        source: 'runner-01',
        time: '09:12:45',
        level: 'info',
        message: m.gallery_review_log5(),
      },
    ],
    [
      {
        id: '6',
        source: 'rules',
        time: '09:12:48',
        level: 'info',
        message: m.gallery_review_log6(),
      },
    ],
    [
      {
        id: '7',
        source: 'runner-01',
        time: '09:12:50',
        level: 'info',
        message: m.gallery_review_log7(),
      },
    ],
  ])
</script>

<div data-testid='review-run' class='space-y-4' bind:clientWidth={width}>
  <div class='flex flex-wrap items-center justify-between gap-2'>
    <h3 class='font-medium'>{m.gallery_review_record()} <span class='ml-1 font-mono text-sm text-base-content/65'>REV-021</span></h3>
    <span class='text-sm text-base-content/65'>{m.gallery_review_stage_hint()}</span>
  </div>
  <Steps {items} current={2} {selected} clickable direction={width < 640
    ? 'vertical'
    : 'horizontal'} class='w-full'
         onchange={(index) => {
           failed = false
           selected = index
         }} />
  <div class='flex flex-wrap items-center justify-between gap-2 border-t border-base-content/10 pt-4'>
    <h4 class='font-semibold'>{items[selected]?.title}</h4>
    <Button variant='ghost' size='xs' disabled={failed} onclick={() => failed = true}>{m.gallery_review_failure()}</Button>
  </div>
  {#key selected}
    <LogViewer entries={groups[selected] ?? []} state={failed
      ? 'failed'
      : selected > 2
      ? 'pending'
      : 'ready'} onretry={() => failed = false} />
  {/key}
</div>
