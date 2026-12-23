<!--
  @component Range
  =============================================================================
  @h-ai/ui - Range 组件
  =============================================================================
  范围滑块组件，支持不同尺寸和颜色变体

  使用 Svelte 5 Runes ($props, $derived)
  使用 DaisyUI range 类
  =============================================================================

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { Range } from '@h-ai/ui'
  const props: ComponentProps<typeof Range> = { value: 50, min: 0, max: 100, step: 5 }
  const component = mount(Range, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { DataAttributes } from '../../types.js'
  import { cn, getDataAttributes } from '../../utils.js'
  import BareInput from './BareInput.svelte'

  /**
   * Range 组件的属性契约；通过公开组件配置使用。
   *
   * @example
   * ```ts
   * import { mount, unmount } from 'svelte'
   * import type { ComponentProps } from 'svelte'
   * import { Range } from '@h-ai/ui'
   * const props: ComponentProps<typeof Range> = { value: 50, min: 0, max: 100, step: 5 }
   * const component = mount(Range, { target: document.body, props })
   * await unmount(component)
   * ```
   */
  interface Props {
    /** 当前值 */
    value?: number
    /** 最小值 */
    min?: number
    /** 最大值 */
    max?: number
    /** 有限正数，默认 1。无效值回退到 1 并隐藏刻度。 */
    step?: number
    /** 尺寸 */
    size?: 'xs' | 'sm' | 'md' | 'lg'
    /** 颜色变体 */
    variant?: 'default' | 'primary' | 'secondary' | 'accent' | 'success' | 'warning' | 'error' | 'info'
    /** 是否显示步长刻度，超过 101 个刻度时保留滑动精度并隐藏刻度。 */
    showSteps?: boolean
    /** 是否禁用 */
    disabled?: boolean
    /** 变化事件 */
    onchange?: (value: number) => void
    /** 输入事件 */
    oninput?: (value: number) => void
    /** 自定义类名 */
    class?: string
  }

  let {
    value = $bindable(0),
    min = 0,
    max = 100,
    step = 1,
    size = 'md',
    variant = 'default',
    showSteps = false,
    disabled = false,
    onchange,
    oninput,
    class: className = '',
    ...restProps
  }: Props & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  const sizeClass = $derived({
    xs: 'range-xs',
    sm: 'range-sm',
    md: 'range-md',
    lg: 'range-lg',
  }[size] || 'range-md')

  const variantClass = $derived({
    default: '',
    primary: 'range-primary',
    secondary: 'range-secondary',
    accent: 'range-accent',
    success: 'range-success',
    warning: 'range-warning',
    error: 'range-error',
    info: 'range-info',
  }[variant] || '')

  const rangeClass = $derived(
    cn(
      'range w-full',
      sizeClass,
      variantClass,
      className,
    ),
  )

  // 默认 0～100 共 101 个刻度。更密的刻度不影响实际可选的数值。
  const validStep = $derived(Number.isFinite(step) && step > 0)
  const stepCount = $derived(showSteps && validStep
    ? Math.floor((max - min) / step) + 1
    : 0)

  function handleInput(e: Event) {
    const target = e.target as HTMLInputElement
    value = Number(target.value)
    oninput?.(value)
  }

  function handleChange(e: Event) {
    const target = e.target as HTMLInputElement
    value = Number(target.value)
    onchange?.(value)
  }
</script>

<div {...dataAttributes} class='w-full'>
  <BareInput
    type='range'
    class={rangeClass}
    {min}
    {max}
    step={validStep ? step : 1}
    value={`${value}`}
    {disabled}
    oninput={handleInput}
    onchange={handleChange}
  />

  {#if stepCount > 0 && stepCount <= 101}
    <div class='mt-1.5 flex w-full justify-between px-2 text-base-content/40' aria-hidden='true'>
      {#each Array.from({ length: stepCount }) as _, index (index)}
        <span class='h-1.5 w-px rounded-full bg-current'></span>
      {/each}
    </div>
  {/if}
</div>
