<!--
  @component AcpSessionList
  显示宿主提供的会话摘要、当前会话及可选分页入口。

  @example
  ```svelte
  <script lang="ts">
    import { AcpSessionList } from '@h-ai/ui/components/scenes/ai/index'
    let selected = $state('')
  </script>
  <AcpSessionList sessions={[{ id: 'one', title: '新功能讨论' }]} currentId={selected} onselect={id => { selected = id }} />
  ```
-->
<script lang='ts'>
  import type { DataAttributes } from '../../../../types.js'
  import type { AcpSessionSummary } from './acp-types.js'
  import { getUILocale, uiM } from '../../../../messages.js'
  import { getDataAttributes } from '../../../../utils.js'
  import Button from '../../../primitives/Button.svelte'

  /**
   * 显示会话并将选择交给宿主。数据属性透传到会话列表区块。
   * @example 模块内部上下文
   * ```ts
   * function sessionProps(onselect: Props['onselect']): Props {
   *   return { sessions: [{ id: 'review', title: '项目审查' }], onselect, 'data-testid': 'agent-sessions' }
   * }
   * ```
   */
  interface Props extends DataAttributes {
    sessions: readonly AcpSessionSummary[]
    currentId?: string
    onselect: (id: string) => void
    onnew?: () => void
    onloadmore?: () => void
    loading?: boolean
    disabled?: boolean
  }

  const {
    sessions,
    currentId,
    onselect,
    onnew,
    onloadmore,
    loading = false,
    disabled = false,
    ...restProps
  }: Props = $props()
  const dataAttributes = $derived(getDataAttributes(restProps))

  const dateFormat = $derived(new Intl.DateTimeFormat(getUILocale(), { dateStyle: 'medium', timeZone: 'UTC' }))

  function dateLabel(value: string | undefined) {
    const timestamp = value
      ? Date.parse(value)
      : Number.NaN
    return Number.isFinite(timestamp)
      ? dateFormat.format(timestamp)
      : ''
  }
</script>

<section aria-label={uiM('acp_sessions')} aria-busy={loading} class='grid gap-1' {...dataAttributes}>
  {#if onnew}
    <Button size='sm' variant='ghost' class='justify-start' {disabled} onclick={onnew}>
      <span class='icon-[tabler--plus] size-4' aria-hidden='true'></span>
      {uiM('acp_session_new')}
    </Button>
  {/if}
  {#if sessions.length}
    <ul class='grid gap-1'>
      {#each sessions as session (session.id)}
        {const date = $derived(dateLabel(session.updatedAt))}
        <li>
          <button type='button'
                  class={[
                    'btn btn-ghost btn-sm h-auto min-h-8 w-full min-w-0 justify-start gap-2 px-2 py-1.5 text-left',
                    { 'bg-base-200': session.id === currentId },
                  ]}
                  aria-current={session.id === currentId
                    ? 'true'
                    : undefined}
                  {disabled}
                  onclick={() => onselect(session.id)}>
            <span class='min-w-0 flex-1 truncate' title={session.title}>{session.title || uiM('acp_session_untitled')}</span>
            {#if date}<time datetime={session.updatedAt} class='shrink-0 text-xs font-normal text-base-content/70'>{date}</time>{/if}
          </button>
        </li>
      {/each}
    </ul>
  {:else}
    <p role='status' class='px-2 py-1 text-sm text-base-content/70'>{uiM(loading ? 'common_loading' : 'acp_sessions_empty')}</p>
  {/if}
  {#if onloadmore}
    <Button size='sm' variant='ghost' {disabled} {loading} onclick={onloadmore}>{uiM('acp_session_more')}</Button>
  {/if}
</section>
