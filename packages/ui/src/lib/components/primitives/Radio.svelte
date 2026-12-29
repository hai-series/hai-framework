<!--
  @component Radio
  =============================================================================
  @h-ai/ui - Radio 组件
  =============================================================================
  单选框组件，支持组模式

  使用 Svelte 5 Runes ($props, $derived, $bindable)
  =============================================================================

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { Radio } from '@h-ai/ui'
  const props: ComponentProps<typeof Radio> = { options: [{ value: 'email', label: '邮件' }], value: 'email' }
  const component = mount(Radio, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts' generics="T = string">
  import type { DataAttributes, RadioProps, SelectOption } from '../../types.js'
  import { getFormFieldContext } from '../../internal/form-context.js'
  import { cn, getDataAttributes, getSizeClass } from '../../utils.js'

  let {
    value = $bindable() as T,
    options = [] as SelectOption<T>[],
    name,
    size = 'md',
    disabled = false,
    direction = 'vertical',
    class: className = '',
    onchange,
    ...restProps
  }: RadioProps<T> & DataAttributes = $props()

  const field = getFormFieldContext()
  const dataAttributes = $derived(getDataAttributes(restProps))
  const containerClass = $derived(
    cn(
      'flex gap-2',
      direction === 'horizontal'
        ? 'flex-row flex-wrap'
        : 'flex-col',
      className,
    ),
  )

  const radioClass = $derived(
    cn(
      'radio',
      getSizeClass(size, 'radio'),
      'radio-primary',
    ),
  )

  function handleChange(optionValue: T) {
    value = optionValue
    onchange?.(optionValue)
  }
</script>

<div {...dataAttributes} class={containerClass} role='radiogroup'>
  {#each options as option (option.value)}
    <label class='label min-w-0 max-w-full cursor-pointer justify-start gap-2 whitespace-normal text-base-content/80 has-disabled:cursor-not-allowed pointer-coarse:min-h-11 pointer-coarse:min-w-11'>
      <input
        type='radio'
        name={name ?? field?.name ?? ''}
        value={String(option.value)}
        class={radioClass}
        checked={value === option.value}
        disabled={disabled || option.disabled}
        onchange={() => handleChange(option.value)}
      />
      <span class='min-w-0 wrap-anywhere'>{option.label}</span>
    </label>
  {/each}
</div>
