<!--
  @component AcpPermission
  显示宿主提供的授权选项，并将选项 ID 返回宿主。

  @example
  ```svelte
  <script lang="ts">
    import { AcpPermission } from '@h-ai/ui/components/scenes/ai/index'
    let selected = $state('')
  </script>
  <AcpPermission options={[{ id: 'once', label: '允许一次', kind: 'allow_once' }]} pending={selected || undefined} onselect={id => { selected = id }} />
  ```
-->
<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { DataAttributes } from '../../../../types.js'
  import type { AcpPermissionOption } from './acp-types.js'
  import { uiM } from '../../../../messages.js'
  import { getDataAttributes } from '../../../../utils.js'
  import Button from '../../../primitives/Button.svelte'

  /**
   * 授权选项及宿主回调。数据属性透传到授权区块。
   * @example 模块内部上下文
   * ```ts
   * function permissionProps(onselect: Props['onselect']): Props {
   *   return { options: [{ id: 'allow', label: '允许一次' }], onselect, 'data-testid': 'agent-permission' }
   * }
   * ```
   */
  interface Props extends DataAttributes {
    title?: string
    description?: string
    status?: 'pending' | 'approved' | 'denied' | 'expired' | 'cancelled'
    resolvedSummary?: string
    details?: Snippet
    options?: readonly AcpPermissionOption[]
    onselect?: (id: string) => void
    pending?: string
    disabled?: boolean
  }

  const {
    title,
    description,
    options = [],
    status = 'pending',
    resolvedSummary,
    details,
    onselect,
    pending,
    disabled = false,
    ...restProps
  }: Props = $props()
  const dataAttributes = $derived(getDataAttributes(restProps))

  const titleId = $props.id()
</script>

<section aria-labelledby={titleId} aria-busy={status === 'pending' && pending !== undefined} class='grid gap-2 rounded-box border border-warning/40 bg-warning/5 p-3' {...dataAttributes}>
  <h3 id={titleId} class='text-sm font-semibold break-words'>{title || (status === 'pending'
    ? uiM('acp_permission')
    : uiM('acp_permission_record'))}</h3>
  {#if description}
    <p class='text-sm break-words whitespace-pre-wrap'>{description}</p>
  {/if}
  {@render details?.()}
  {#if status !== 'pending'}
    <p role='status' class='text-sm font-medium'>{uiM(`acp_status_${status}`)}</p>
    {#if resolvedSummary}<p class='text-sm whitespace-pre-wrap break-words'>{resolvedSummary}</p>{/if}
  {:else if onselect}
    <div class='flex flex-wrap gap-2'>
      {#each options as option (option.id)}
        <Button size='sm'
                variant={option.kind?.startsWith('reject_')
                  ? 'ghost'
                  : 'default'}
                outline
                disabled={disabled || pending !== undefined}
                loading={pending === option.id}
                onclick={() => onselect?.(option.id)}>
          {option.label}
        </Button>
      {/each}
    </div>
  {/if}
</section>
