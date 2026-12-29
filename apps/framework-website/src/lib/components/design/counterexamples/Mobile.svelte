<script lang='ts'>
  import { BottomNav } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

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
  let active = $state('home')
</script>

<div class='relative mx-auto max-w-[390px] overflow-hidden [transform:translateZ(0)]'>
  <div class='h-60 overflow-y-auto'>
    {#each [1, 2, 3, 4, 5, 6, 7, 8] as index (index)}
      <p class='border-b border-base-300 p-4'>{items.find(item => item.id === active)?.label} · {index}</p>
    {/each}
  </div>
  <BottomNav {items} {active} onchange={id => active = id} />
</div>
