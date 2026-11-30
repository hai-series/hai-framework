<!--
  @component AcpStopButton
  由宿主取消当前轮次，取消中禁止重复提交。

  @example
  ```svelte
  <script lang="ts">
    import { AcpStopButton } from '@h-ai/ui/components/scenes/ai/index'
    let stopping = $state(false)
  </script>
  <AcpStopButton pending={stopping} onstop={() => { stopping = true }} />
  ```
-->
<script lang='ts'>
  import { uiM } from '../../../../messages.js'
  import Button from '../../../primitives/Button.svelte'

  const {
    onstop,
    pending = false,
    disabled = false,
  }: { onstop: () => void, pending?: boolean, disabled?: boolean } = $props()
</script>

<Button size='sm' variant='ghost' {disabled} loading={pending} onclick={onstop}>
  {#if !pending}
    <span class='icon-[tabler--player-stop] size-4' aria-hidden='true'></span>
  {/if}
  {uiM(pending ? 'acp_stopping' : 'acp_stop')}
</Button>
