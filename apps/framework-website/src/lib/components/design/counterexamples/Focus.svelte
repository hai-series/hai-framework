<script lang='ts'>
  import { Button, Modal } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let open = $state(false)
  let index = $state(0)
  const simulated = [
    m.design_background(),
    m.design_search(),
    m.ui_settings(),
  ]
</script>

<div class='p-4'>
  <Button onclick={() => {
    index = 0
    open = true
  }}>{m.design_edit()}</Button>
</div>
<Modal bind:open title={m.design_focus_pos()}>
  <div class='grid gap-4'>
    <p role='status'>{m.design_focus_pos()} · {simulated[index]}</p>
    <Button onclick={() => index = (index + 1) % simulated.length}>{m.design_step()}</Button>
    <Button onclick={() => open = false}>{m.ui_back()}</Button>
  </div>
</Modal>
