<!--
  @component Switch
  =============================================================================
  @h-ai/ui - Switch 组件
  =============================================================================
  开关组件

  使用 Svelte 5 Runes ($props, $derived, $bindable)
  =============================================================================

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { Switch } from '@h-ai/ui'
  const props: ComponentProps<typeof Switch> = { label: '开启通知', checked: true }
  const component = mount(Switch, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { DataAttributes, SwitchProps } from '../../types.js'
  import { getFormFieldContext } from '../../internal/form-context.js'
  import { cn, generateId, getDataAttributes, getSizeClass } from '../../utils.js'

  let {
    checked = $bindable(false),
    label = '',
    size = 'md',
    disabled = false,
    class: className = '',
    onchange,
    ...restProps
  }: SwitchProps & DataAttributes = $props()

  const field = getFormFieldContext()
  const dataAttributes = $derived(getDataAttributes(restProps))
  const id = generateId('switch')

  const hasToggleColorVariant = $derived(
    /\btoggle-(?:primary|secondary|accent|neutral|success|warning|info|error)\b/.test(className),
  )

  const toggleClass = $derived(
    cn(
      'toggle',
      getSizeClass(size, 'toggle'),
      !hasToggleColorVariant && 'toggle-primary',
      className,
    ),
  )

  function handleChange(e: Event & { currentTarget: HTMLInputElement }) {
    checked = e.currentTarget.checked
    onchange?.(checked)
  }
</script>

<div {...dataAttributes} class='inline-flex min-w-0 max-w-full'>
  <label class='label min-w-0 cursor-pointer gap-2 whitespace-normal text-base-content/80 has-disabled:cursor-not-allowed pointer-coarse:min-h-11 pointer-coarse:min-w-11' for={id}>
    <input
      {id}
      name={field?.name}
      type='checkbox'
      class={toggleClass}
      {disabled}
      bind:checked
      onchange={handleChange}
    />
    {#if label}
      <span class='min-w-0 wrap-anywhere'>{label}</span>
    {/if}
  </label>
</div>
