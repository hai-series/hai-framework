<!--
  @component Steps
  =============================================================================
  @h-ai/ui - Steps 组件
  =============================================================================
  步骤条组件

  使用 Svelte 5 Runes ($props, $derived)
  =============================================================================

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { Steps } from '@h-ai/ui'
  const props: ComponentProps<typeof Steps> = { items: [{ title: '填写资料' }, { title: '确认' }], current: 0 }
  const component = mount(Steps, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { DataAttributes, StepsProps } from '../../types.js'
  import { uiM } from '../../messages.js'
  import { cn, getDataAttributes } from '../../utils.js'

  const {
    items = [],
    current = 0,
    selected,
    direction = 'horizontal',
    size = 'md',
    clickable = false,
    class: className = '',
    onchange,
    ...restProps
  }: StepsProps & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  const containerClass = $derived(
    cn(
      direction === 'vertical' && 'steps-vertical',
      className,
    ),
  )

  const stepSizeClass = $derived({
    xs: 'step-xs',
    sm: 'step-sm',
    md: '',
    lg: 'step-lg',
  }[size] || '')

  const labels = $derived({
    completed: uiM('steps_completed'),
    current: uiM('steps_current'),
    pending: uiM('steps_pending'),
    skipped: uiM('steps_skipped'),
    failed: uiM('steps_failed'),
  })
</script>

<ul {...dataAttributes} class='steps {containerClass}'>
  {#each items as item, index (index)}
    {@const status = item.status ?? (index < current
      ? 'completed'
      : index === current
      ? 'current'
      : 'pending')}
    {@const symbol = {
      completed: '✓',
      failed: '×',
      skipped: '–',
      current: index + 1,
      pending: index + 1,
    }[status]}
    <li
      class={cn('step', clickable && 'relative', stepSizeClass, (status === 'completed' || status === 'current') && 'step-primary', status === 'failed' && 'step-error')}
      data-content={item.icon || symbol}
    >
      {#snippet content()}
        <span class='font-medium'>{item.title}</span>
        {#if item.status}
          <span class={cn('text-xs', status === 'failed'
            ? 'text-error'
            : status === 'current'
            ? 'text-primary'
            : 'text-base-content/70')}>{labels[status]}</span>
        {/if}
        {#if item.description}
          <span class='text-xs text-base-content/60'>{item.description}</span>
        {/if}
      {/snippet}
      {#if clickable}
        <button
          type='button'
          class='step-content cursor-pointer after:absolute after:inset-0 after:z-10 rounded-field px-2 py-1 hover:bg-base-200 aria-pressed:bg-primary/10 disabled:cursor-default disabled:opacity-60'
          disabled={item.disabled}
          aria-current={status === 'current'
            ? 'step'
            : undefined}
          aria-pressed={selected === undefined
            ? undefined
            : selected === index}
          onclick={() => onchange?.(index)}
        >
          {@render content()}
        </button>
      {:else}
        <div class='step-content' aria-current={status === 'current'
          ? 'step'
          : undefined}>
          {@render content()}
        </div>
      {/if}
    </li>
  {/each}
</ul>

<style>
  .step-content {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    text-align: left;
  }
  .steps:not(.steps-vertical) .step-content {
    align-self: start;
  }
  .steps-vertical .step-content {
    margin-left: 0.5rem;
  }
</style>
