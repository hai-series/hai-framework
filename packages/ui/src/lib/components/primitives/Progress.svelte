<!--
  @component Progress
  =============================================================================
  @h-ai/ui - Progress 组件
  =============================================================================
  进度条组件

  使用 Svelte 5 Runes ($props, $derived)
  =============================================================================

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { Progress } from '@h-ai/ui'
  const props: ComponentProps<typeof Progress> = { value: 65, max: 100, showLabel: true }
  const component = mount(Progress, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { DataAttributes, ProgressProps } from '../../types.js'
  import { cn, getDataAttributes, getProgressVariantClass } from '../../utils.js'

  const {
    value,
    max = 100,
    step,
    striped = false,
    animated = false,
    size = 'md',
    variant = 'primary',
    showLabel = false,
    class: className = '',
    ...restProps
  }: ProgressProps & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  const sizeMap = {
    'xs': 'h-1',
    'sm': 'h-2',
    'md': 'h-3',
    'lg': 'h-4',
    'xl': 'h-5',
    '2xl': 'h-6',
    '3xl': 'h-7',
    '4xl': 'h-8',
  }

  const displayed = $derived.by(() => {
    if (!step || !Number.isFinite(step) || step <= 0 || value <= 0 || value >= max)
      return value
    // 十进制整步可能略小于整数，例如 0.3 / 0.1。
    const units = value / step
    return Math.min(value, Math.floor(units + Number.EPSILON * units) * step)
  })
  const percentage = $derived(Math.min(100, Math.max(0, (displayed / max) * 100)))

  const progressClass = $derived(
    cn(
      'progress w-full',
      getProgressVariantClass(variant),
      sizeMap[size],
      className,
    ),
  )
</script>

<div {...dataAttributes} class={[
  'w-full',
  { decorated: striped || animated },
]}>
  <progress class={progressClass} value={displayed} {max}></progress>
  {#if striped || animated}
    <span aria-hidden='true' class={[
      'stripes',
      { animated },
    ]} style:width={`${percentage}%`}></span>
  {/if}

  {#if showLabel}
    <div class='text-xs text-center mt-1'>
      {percentage.toFixed(0)}%
    </div>
  {/if}
</div>

<style>
  .decorated {
    display: grid;
  }

  .decorated progress,
  .stripes {
    grid-area: 1 / 1;
  }

  .stripes {
    position: relative;
    border-radius: var(--radius-box);
    pointer-events: none;
    background: linear-gradient(135deg, #fff4 25%, transparent 25% 50%, #fff4 50% 75%, transparent 75%) 0 0 / 1rem 1rem;
  }

  @media (prefers-reduced-motion: no-preference) {
    .animated {
      animation: slide 0.8s linear infinite;
    }
  }

  @keyframes slide {
    to { background-position: 1rem 0; }
  }
</style>
