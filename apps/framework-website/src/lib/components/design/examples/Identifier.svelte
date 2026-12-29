<script lang='ts'>
  import { Button, Modal } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  const order = 'SO-2026-12300057-0418'
  let open = $state(false)
  let copied = $state(false)
  async function copy() {
    try {
      await navigator.clipboard.writeText(order)
      copied = true
    }
    catch {
      // 无剪贴板权限时，订单号仍可手动选中。
      copied = false
    }
  }
</script>

<div class='flex flex-wrap items-center justify-between gap-3 p-5'>
  <span>{order.slice(0, 7)}…{order.slice(-4)}</span>
  <Button variant='outline' onclick={() => {
    copied = false
    open = true
  }}>{m.design_show()}</Button>
</div>
<Modal title={m.design_orders()} bind:open>
  <p class='mb-4 select-all font-mono wrap-anywhere'>{order}</p>
  <Button variant='primary' onclick={copy}>{copied
    ? m.ui_copied()
    : m.design_copy()}</Button>
</Modal>
