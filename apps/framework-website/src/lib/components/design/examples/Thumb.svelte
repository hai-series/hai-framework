<script lang='ts'>
  import { BottomNav, PageLayout, SafeArea } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let active = $state('home')
  const items = [
    {
      id: 'home',
      label: m.ui_overview(),
      iconClass: 'icon-[tabler--home]',
    },
    {
      id: 'tasks',
      label: m.ui_tasks(),
      iconClass: 'icon-[tabler--list-check]',
    },
    {
      id: 'inbox',
      label: m.ui_inbox(),
      iconClass: 'icon-[tabler--mail]',
    },
  ]
</script>

<div class='relative mx-auto max-w-[390px] overflow-hidden rounded-box [transform:translateZ(0)]'>
  <PageLayout mobile class='flex h-80 min-h-0 flex-col bg-base-200' mainClass='min-h-0 flex-1 overflow-auto'>
    <SafeArea>
      <div class='space-y-2 p-3 pb-24'>
        {#each Array.from({ length: 8 }, (_, i) => i + 1) as number (number)}
          <div class='rounded-field bg-base-100 p-3'>{items.find(item => item.id === active)?.label} · {number}</div>
        {/each}
      </div>
    </SafeArea>
    {#snippet footer()}<BottomNav {items} {active} onchange={id => active = id} safeArea />{/snippet}
  </PageLayout>
</div>
