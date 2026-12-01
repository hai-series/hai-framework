<!--
  @component AcpTerminal
  以纯文本显示宿主从终端取得的输出及退出状态。

  @example
  ```svelte
  <script lang="ts">
    import { AcpTerminal } from '@h-ai/ui/components/scenes/ai/index'
  </script>
  <AcpTerminal output="2 tests passed" exitCode={0} />
  ```
-->
<script lang='ts'>
  import type { DataAttributes } from '../../../../types.js'
  import { uiM } from '../../../../messages.js'
  import { getDataAttributes } from '../../../../utils.js'

  /**
   * 以纯文本显示终端输出。数据属性透传到外层 figure。
   * @example 模块内部上下文
   * ```ts
   * const props: Props = { output: 'Tests passed', exitCode: 0, 'data-testid': 'agent-terminal' }
   * ```
   */
  interface Props extends DataAttributes {
    output: string
    exitCode?: number | null
    signal?: string | null
    truncated?: boolean
  }

  const {
    output,
    exitCode,
    signal,
    truncated = false,
    ...restProps
  }: Props = $props()
  const dataAttributes = $derived(getDataAttributes(restProps))

  // 终端控制序列只用于交互式终端，这里只显示纯文本。
  const escape = String.fromCharCode(27)
  const osc = `(?:${escape}\\]|\\u009d)[^\\u0007${escape}\\u009c]*(?:\\u0007|${escape}\\\\|\\u009c)`
  const csi = `(?:${escape}\\[|\\u009b)[0-?]*[ -/]*[@-~]`
  const remainingEscape = `${escape}[ -/]*[0-~]`
  // eslint-disable-next-line regexp/no-obscure-range -- ECMA-48 定义 CSI 参数、中间和终止字节范围。
  const ansi = new RegExp(`${osc}|${csi}|${remainingEscape}`, 'g')
  const visibleOutput = $derived(output.replace(ansi, '').replaceAll('\r\n', '\n').replaceAll('\r', '\n'))
</script>

<figure aria-label={uiM('acp_terminal')} class='min-w-0 overflow-hidden rounded-box border border-base-300 text-sm' {...dataAttributes}>
  <pre class='max-h-72 overflow-auto bg-base-200 p-3 whitespace-pre-wrap break-words'>{visibleOutput}</pre>
  {#if exitCode != null || signal || truncated}
    <figcaption class='flex flex-wrap gap-x-3 gap-y-1 p-2 text-xs text-base-content/70'>
      {#if exitCode != null}<span>{uiM('acp_terminal_exit', { code: exitCode })}</span>{/if}
      {#if signal}<span>{uiM('acp_terminal_signal', { signal })}</span>{/if}
      {#if truncated}<span>{uiM('acp_terminal_truncated')}</span>{/if}
    </figcaption>
  {/if}
</figure>
