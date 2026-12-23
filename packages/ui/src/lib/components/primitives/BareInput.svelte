<!--
  @component BareInput
  =============================================================================
  @h-ai/ui - BareInput 组件
  =============================================================================
  无样式输入框组件，仅渲染原生 input

  使用 Svelte 5 Runes ($props, $bindable)
  =============================================================================

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { BareInput } from '@h-ai/ui'
  const props: ComponentProps<typeof BareInput> = { name: 'query', type: 'search' }
  const component = mount(BareInput, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { BareInputProps, DataAttributes } from '../../types.js'
  import { getFormFieldContext } from '../../internal/form-context.js'
  import { getDataAttributes } from '../../utils.js'

  let {
    value = $bindable(''),
    type = 'text',
    placeholder,
    disabled = false,
    readonly = false,
    required = false,
    class: className = '',
    id,
    name,
    autocomplete,
    pattern,
    list,
    accept,
    multiple,
    minlength,
    maxlength,
    min,
    max,
    step,
    inputmode,
    inputRef = $bindable<HTMLInputElement | undefined>(),
    role,
    ariaExpanded,
    ariaControls,
    ariaAutocomplete,
    ariaInvalid,
    ariaDescribedby,
    oninput,
    onchange,
    onkeydown,
    onblur,
    onfocus,
    oninvalid,
    ...restProps
  }: BareInputProps & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  const field = getFormFieldContext()
  function handleInput(e: Event & { currentTarget: HTMLInputElement }) {
    // 文件输入的 value 由浏览器管理，不能把 fakepath 写回原生控件。
    if (type !== 'file')
      value = e.currentTarget.value
    oninput?.(e)
  }

  function handleChange(e: Event & { currentTarget: HTMLInputElement }) {
    onchange?.(e)
  }

  function handleKeydown(e: KeyboardEvent & { currentTarget: HTMLInputElement }) {
    onkeydown?.(e)
  }

  function handleBlur(e: FocusEvent & { currentTarget: HTMLInputElement }) {
    onblur?.(e)
  }

  function handleFocus(e: FocusEvent & { currentTarget: HTMLInputElement }) {
    onfocus?.(e)
  }
</script>

<input {...dataAttributes}
       bind:this={inputRef}
       id={id ?? field?.controlId}
       aria-invalid={ariaInvalid ?? (field?.error ? true : undefined)}
       aria-describedby={ariaDescribedby ?? field?.messageId}
       name={name ?? field?.name}
       {type}
       {placeholder}
       {disabled}
       {readonly}
       {required}
       {pattern}
       {list}
       {accept}
       {multiple}
       {minlength}
       {min}
       {max}
       {maxlength}
       {step}
       inputmode={inputmode}
       autocomplete={autocomplete as HTMLInputElement['autocomplete']}
       role={role}
       aria-expanded={ariaExpanded}
       aria-controls={ariaControls}
       aria-autocomplete={ariaAutocomplete}
       class={className}
       value={type === 'file'
         ? undefined
         : value}
       oninput={handleInput}
       onchange={handleChange}
       onkeydown={handleKeydown}
       onblur={handleBlur}
       onfocus={handleFocus}
       oninvalid={oninvalid}
/>
