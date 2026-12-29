<script lang='ts'>
  import { Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const messages = [
    m.ui_design_text(),
    m.ui_release_text(),
    m.ui_team_text(),
  ]
  let selected = $state(0)
</script>

<div class='grid grid-cols-[66%_1fr]'>
  <div class='grid content-start gap-2 bg-base-200 p-3'>
    {#each ['Lin', 'Sam', 'Mina'] as person, i (person)}
      <Button variant={i === selected
        ? 'primary'
        : 'outline'} onclick={() => selected = i}>{person}</Button>
    {/each}
  </div>
  <p class='min-w-0 p-3 wrap-anywhere'>{messages[selected]}</p>
</div>
