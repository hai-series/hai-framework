<!--
  @component PasswordInput
  密码输入框组件，支持显示/隐藏切换和密码强度指示。
  内置多语言支持，自动跟随全局 locale。

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { PasswordInput } from '@h-ai/ui'
  const props: ComponentProps<typeof PasswordInput> = { value: '', autocomplete: 'new-password', showStrength: true, minLength: 12 }
  const component = mount(PasswordInput, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { DataAttributes, FormText, Size } from '../../../types.js'
  import { getFormFieldContext } from '../../../internal/form-context.js'
  import { createControlValidation, resolveFormText, useControlFeedback } from '../../../internal/form-validation.svelte.js'
  import { uiM } from '../../../messages.js'
  import { cn, getDataAttributes } from '../../../utils.js'
  import { getFormControlSizeClasses } from '../../control-size.js'
  import BareButton from '../../primitives/BareButton.svelte'
  import BareInput from '../../primitives/BareInput.svelte'
  import Progress from '../../primitives/Progress.svelte'

  const PASSWORD_LOWERCASE_REGEX = /[a-z]/
  const PASSWORD_UPPERCASE_REGEX = /[A-Z]/
  const PASSWORD_DIGIT_REGEX = /\d/
  const PASSWORD_SPECIAL_CHAR_REGEX = /[^a-z0-9]/i

  /**
   * PasswordInput 组件的属性契约；通过公开组件配置使用。
   *
   * @example
   * ```ts
   * import { mount, unmount } from 'svelte'
   * import type { ComponentProps } from 'svelte'
   * import { PasswordInput } from '@h-ai/ui'
   * const props: ComponentProps<typeof PasswordInput> = { value: '', autocomplete: 'new-password', showStrength: true, minLength: 12 }
   * const component = mount(PasswordInput, { target: document.body, props })
   * await unmount(component)
   * ```
   */
  interface Props {
    /** 元素 ID */
    id?: string
    /** 值 */
    value?: string
    /** autocomplete */
    autocomplete?: string
    /** 占位符 */
    placeholder?: string
    /** 尺寸 */
    size?: Size
    /** 是否禁用 */
    disabled?: boolean
    /** 是否只读 */
    readonly?: boolean
    /** 是否必填 */
    required?: boolean
    /** 错误消息 */
    error?: FormText
    /** 是否显示切换按钮 */
    showToggle?: boolean
    /** 是否显示密码强度 */
    showStrength?: boolean
    /** 最小长度；提供时校验，省略时仅以 8 位为基准计算强度。 */
    minLength?: number
    /** 自定义类名 */
    class?: string
    /** 输入框引用 */
    inputRef?: HTMLInputElement
    /** 输入事件 */
    oninput?: (e: Event & { currentTarget: HTMLInputElement }) => void
    /** 变化事件 */
    onchange?: (e: Event & { currentTarget: HTMLInputElement }) => void
    /** 无效事件 */
    oninvalid?: (e: Event & { currentTarget: HTMLInputElement }) => void
  }

  let {
    id,
    value = $bindable(''),
    autocomplete,
    placeholder = '',
    size = 'md',
    disabled = false,
    readonly = false,
    required = false,
    error = '',
    showToggle = true,
    showStrength = false,
    minLength,
    class: className = '',
    inputRef = $bindable<HTMLInputElement | undefined>(),
    oninput,
    onchange,
    oninvalid,
    ...restProps
  }: Props & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  const field = getFormFieldContext()
  const validation = createControlValidation(undefined, () => [
    value,
    required,
    readonly,
    disabled,
    minLength,
  ])
  const uniqueId = $props.id()
  const messageId = `${uniqueId}-error`
  const localError = $derived(resolveFormText(error) || validation.message)
  const effectiveError = $derived(field?.error || localError)
  useControlFeedback(() => resolveFormText(error) || validation.message)
  $effect(() => {
    if (inputRef)
      inputRef.setCustomValidity(validation.message)
  })
  let showPassword = $state(false)
  const sizeClasses = $derived(getFormControlSizeClasses(size))

  // 图标大小
  const iconSize = $derived(
    size === 'xs'
      ? 'size-3.5'
      : size === 'sm'
      ? 'size-3.5'
      : size === 'lg'
      ? 'size-5'
      : 'size-4',
  )

  // 计算密码强度
  const strength = $derived.by(() => {
    if (!value)
      return { score: 0, label: '', color: '' }

    let score = 0

    // 长度检查
    if (value.length >= (minLength ?? 8))
      score += 1
    if (value.length >= 12)
      score += 1

    // 复杂度检查
    if (PASSWORD_LOWERCASE_REGEX.test(value))
      score += 1
    if (PASSWORD_UPPERCASE_REGEX.test(value))
      score += 1
    if (PASSWORD_DIGIT_REGEX.test(value))
      score += 1
    if (PASSWORD_SPECIAL_CHAR_REGEX.test(value))
      score += 1

    // 返回强度等级
    if (score <= 2) {
      return {
        score: 1,
        label: uiM('password_strength_weak'),
        color: 'bg-error',
      }
    }
    if (score <= 4) {
      return {
        score: 2,
        label: uiM('password_strength_fair'),
        color: 'bg-warning',
      }
    }
    if (score <= 5) {
      return {
        score: 3,
        label: uiM('password_strength_good'),
        color: 'bg-success',
      }
    }
    return {
      score: 4,
      label: uiM('password_strength_strong'),
      color: 'bg-primary',
    }
  })

  function handleInput(e: Event & { currentTarget: HTMLInputElement }) {
    validation.input(e.currentTarget)
    value = e.currentTarget.value
    oninput?.(e)
  }

  function handleChange(e: Event & { currentTarget: HTMLInputElement }) {
    onchange?.(e)
  }

  function togglePassword() {
    showPassword = !showPassword
  }
</script>

<div {...dataAttributes} class='fieldset w-full'>
  <!-- 输入框容器 -->
  <div class={cn(
    'hai-control-surface flex w-full min-w-0 items-center overflow-hidden rounded-lg border bg-base-100',
    sizeClasses.height,
    effectiveError
      ? 'border-error/60 focus-within:ring-2 focus-within:ring-error/15'
      : 'border-base-content/45 focus-within:border-primary focus-within:ring-2 focus-within:ring-primary/20',
    'transition-[border-color,box-shadow] duration-150',
    disabled && 'opacity-50 cursor-not-allowed',
    className,
  )}>
    <BareInput
      type={showPassword ? 'text' : 'password'}
      {id}
      class={cn('flex-1 min-w-0 h-full bg-transparent border-none outline-none placeholder:text-base-content/80', sizeClasses.spacing)}
      bind:value
      bind:inputRef={inputRef}
      {placeholder}
      {autocomplete}
      {disabled}
      {readonly}
      {required}
      minlength={minLength}
      ariaInvalid={effectiveError ? true : undefined}
      ariaDescribedby={[
        field?.messageId,
        localError && !field?.error
          ? messageId
          : '',
      ].filter(Boolean).join(' ') || undefined}
      oninput={handleInput}
      onchange={handleChange}
      onblur={e => validation.blur(e.currentTarget)}
      oninvalid={(e) => {
        e.preventDefault()
        validation.validate(e.currentTarget)
        if (!e.currentTarget.form || e.currentTarget.form.querySelector(':invalid') === e.currentTarget)
          e.currentTarget.focus()
        oninvalid?.(e)
      }}
    />

    {#if showToggle}
      <!-- 切换按钮 -->
      <BareButton
        type='button'
        class='flex items-center justify-center h-full w-10 shrink-0 text-base-content/70 hover:bg-base-content/5 hover:text-base-content pointer-coarse:w-11 transition-colors'
        onclick={togglePassword}
        tabindex={-1}
        {disabled}
        ariaLabel={showPassword
          ? uiM('password_hide')
          : uiM('password_show')}
      >
        <span class={cn(
          showPassword ? 'icon-[tabler--eye-off]' : 'icon-[tabler--eye]',
          iconSize,
        )}></span>
      </BareButton>
    {/if}
  </div>

  {#if showStrength && value}
    <div class='mt-2'>
      <Progress
        value={strength.score}
        max={4}
        size='xs'
        variant={strength.score <= 1
          ? 'error'
          : strength.score <= 2
          ? 'warning'
          : strength.score <= 3
          ? 'success'
          : 'primary'}
      />
      <span class='text-xs text-base-content/75 mt-1 block'>
        {uiM('password_strength_label')} {strength.label}
      </span>
    </div>
  {/if}

  {#if localError && !field?.error}
    <p id={messageId} class='sr-only'>{localError}</p>
  {/if}
</div>
