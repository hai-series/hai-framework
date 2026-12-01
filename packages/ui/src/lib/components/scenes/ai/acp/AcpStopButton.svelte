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
  import type { DataAttributes } from '../../../../types.js'
  import { uiM } from '../../../../messages.js'
  import { getDataAttributes } from '../../../../utils.js'
  import Button from '../../../primitives/Button.svelte'

  /**
   * 在任务中发出停止请求。数据属性透传到实际按钮。
   * @example 模块内部上下文
   * ```ts
   * function stopProps(onstop: Props['onstop']): Props {
   *   return { onstop, 'data-testid': 'stop-agent' }
   * }
   * ```
   */
  interface Props extends DataAttributes {
    onstop: () => void
    pending?: boolean
    disabled?: boolean
  }

  const {
    onstop,
    pending = false,
    disabled = false,
    ...restProps
  }: Props = $props()
  const dataAttributes = $derived(getDataAttributes(restProps))
</script>

<Button size='sm' variant='ghost' {disabled} loading={pending} onclick={onstop} {...dataAttributes}>
  {#if !pending}
    <span class='icon-[tabler--player-stop] size-4' aria-hidden='true'></span>
  {/if}
  {uiM(pending ? 'acp_stopping' : 'acp_stop')}
</Button>
