<script lang='ts'>
  import { Button } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let settings = $state(true)
  let account = $state(true)
</script>

<div class='p-4'>
  <div class='flex flex-wrap gap-1'>
    <Button variant={settings ? 'primary' : 'ghost'} onclick={() => settings = true}>{m.ui_settings()}</Button>
    <Button variant={settings ? 'ghost' : 'primary'} onclick={() => settings = false}>{m.ui_members()}</Button>
  </div>
  <div class='mt-3 grid grid-cols-2'>
    <div class='grid gap-1 bg-base-200 p-2'>
      <Button variant={account ? 'outline' : 'ghost'} onclick={() => account = true}>{m.ui_account()}</Button>
      <Button variant={account ? 'ghost' : 'outline'} onclick={() => account = false}>{m.ui_notice()}</Button>
    </div>
    <div class='p-3'>{settings
      ? account
        ? m.ui_account()
        : m.ui_notice()
      : 'Yuki · Mina · Lin'}</div>
  </div>
</div>
