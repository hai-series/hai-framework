<!--
  @component TagInput
  =============================================================================
  @h-ai/ui - TagInput 组件
  =============================================================================
  标签输入框组件

  使用 Svelte 5 Runes ($props, $state, $bindable)
  =============================================================================

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { TagInput } from '@h-ai/ui'
  const props: ComponentProps<typeof TagInput> = { tags: ['Svelte'], maxTags: 5 }
  const component = mount(TagInput, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { DataAttributes, TagInputProps } from '../../types.js'
  import { getFormFieldContext } from '../../internal/form-context.js'
  import { attachGlassPointer } from '../../internal/glass-pointer.js'
  import { uiM } from '../../messages.js'
  import { cn, getDataAttributes } from '../../utils.js'
  import { getFormControlSizeClasses } from '../control-size.js'
  import BareInput from '../primitives/BareInput.svelte'
  import Tag from '../primitives/Tag.svelte'

  let {
    tags = $bindable([]),
    placeholder,
    maxTags = 0,
    allowDuplicates = false,
    disabled = false,
    size = 'md',
    class: className = '',
    onchange,
    ...restProps
  }: TagInputProps & DataAttributes = $props()

  const field = getFormFieldContext()
  const dataAttributes = $derived(getDataAttributes(restProps))
  const sizeClasses = $derived(getFormControlSizeClasses(size))
  let inputValue = $state('')
  let inputElement = $state<HTMLInputElement | undefined>(undefined)

  const displayPlaceholder = $derived(placeholder ?? uiM('tag_input_placeholder'))

  const containerClass = $derived(
    cn(
      'hai-control-surface flex h-auto w-full min-w-0 flex-wrap items-center gap-1.5 rounded-lg border border-base-content/15 bg-base-100 py-1 transition-[border-color,box-shadow] duration-150 focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/10',
      sizeClasses.minHeight,
      sizeClasses.spacing,
      disabled && 'cursor-not-allowed opacity-50',
      className,
    ),
  )

  const canAddMore = $derived(maxTags === 0 || tags.length < maxTags)

  function addTag(value: string) {
    const trimmed = value.trim()
    if (!trimmed)
      return
    if (!allowDuplicates && tags.includes(trimmed))
      return
    if (!canAddMore)
      return

    tags = [...tags, trimmed]
    inputValue = ''
    onchange?.(tags)
  }

  function removeTag(index: number) {
    tags = tags.filter((_, i) => i !== index)
    onchange?.(tags)
  }

  function handleKeydown(e: KeyboardEvent) {
    if (e.key === 'Enter') {
      e.preventDefault()
      addTag(inputValue)
    }
    else if (e.key === 'Backspace' && !inputValue && tags.length > 0) {
      removeTag(tags.length - 1)
    }
  }

  function handleBlur() {
    if (inputValue.trim()) {
      addTag(inputValue)
    }
  }
</script>

<div {...dataAttributes} {@attach attachGlassPointer} class='fieldset w-full min-w-0' data-form-wide>
  <div
    class={containerClass}
    onclick={() => inputElement?.focus()}
    onkeydown={e => e.key === 'Enter' && inputElement?.focus()}
    role='textbox'
    tabindex='-1'
  >
    {#each tags as tag, index (index)}
      {#if field?.name}
        <input type='hidden' name={field.name} value={tag} {disabled} />
      {/if}
      <Tag
        text={tag}
        size='sm'
        variant='primary'
        class='badge-soft bg-primary/10 py-0.5 text-base-content'
        closable={!disabled}
        onclose={() => removeTag(index)}
      />
    {/each}

    {#if canAddMore && !disabled}
      <BareInput
        type='text'
        name=''
        class='flex-1 min-w-[min(100%,7rem)] bg-transparent border-none outline-none placeholder:text-base-content/80'
        bind:value={inputValue}
        bind:inputRef={inputElement}
        placeholder={displayPlaceholder}
        {disabled}
        onkeydown={handleKeydown}
        onblur={handleBlur}
      />
    {/if}
  </div>
</div>
