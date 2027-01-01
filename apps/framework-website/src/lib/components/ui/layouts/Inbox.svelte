<script lang='ts'>
  import { MasterDetail } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const mail = [
    {
      title: m.ui_design(),
      body: m.ui_design_text(),
      from: 'Lin',
    },
    {
      title: m.ui_release(),
      body: m.ui_release_text(),
      from: 'Sam',
    },
    {
      title: m.ui_team(),
      body: m.ui_team_text(),
      from: 'Mina',
    },
  ]
  let selected = $state(0)
  let active = $state(false)
</script>

<MasterDetail bind:active class='h-[26rem]'>
  {#snippet list()}
    <div class='p-3'>
      <h2 class='mb-4 px-2 text-xl font-semibold'>{m.ui_inbox()}</h2>
      {#each mail as item, index (item.title)}
        <button class={[
          'block w-full rounded-lg p-3 text-start hover:bg-base-200',
          { 'bg-base-200': selected === index && active },
        ]} type='button' aria-current={selected === index && active}
                onclick={() => {
                  selected = index
                  active = true
                }}>
          <b class='text-sm'>{item.from}</b>
          <div class='mt-1 text-sm'>{item.title}</div>
          <div class='truncate text-xs opacity-55'>{item.body}</div>
        </button>
      {/each}
    </div>
  {/snippet}
  {#snippet detail()}
    <article class='space-y-5 p-6'>
      <h2 class='text-2xl font-semibold'>{mail[selected].title}</h2>
      <b class='text-primary'>{mail[selected].from}</b>
      <p class='leading-7'>{mail[selected].body}</p>
    </article>
  {/snippet}
</MasterDetail>
