<!--
  @component DatePicker
  日期选择器组件，基于 Bits UI headless + DaisyUI 样式。
  包含日期输入框 + 弹出日历，支持键盘分段输入。

  @prop {DateValue} value - 选中日期（双向绑定）
  @prop {DateValue} minValue - 最小可选日期
  @prop {DateValue} maxValue - 最大可选日期
  @prop {string} placeholder - 输入框占位文本
  @prop {Size} size - 输入框尺寸
  @prop {boolean} disabled - 是否禁用
  @prop {string} error - 错误消息
  @prop {function} onchange - 日期变更回调

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { DatePicker } from '@h-ai/ui'
  const props: ComponentProps<typeof DatePicker> = { weekStartsOn: 1, size: 'md' }
  const component = mount(DatePicker, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { DateValue } from '@internationalized/date'
  import type { DataAttributes, FormText, Size } from '../../types.js'
  import { DatePicker as BitsDatePicker } from 'bits-ui'
  import { tick } from 'svelte'
  import { getFormFieldContext } from '../../internal/form-context.js'
  import { resolveFormText, useControlFeedback } from '../../internal/form-validation.svelte.js'
  import { attachGlassPointer } from '../../internal/glass-pointer.js'
  import { cn, getDataAttributes } from '../../utils.js'
  import { getFormControlSizeClasses } from '../control-size.js'

  /**
   * DatePicker 组件的属性契约；通过公开组件配置使用。
   *
   * @example
   * ```ts
   * import { mount, unmount } from 'svelte'
   * import type { ComponentProps } from 'svelte'
   * import { DatePicker } from '@h-ai/ui'
   * const props: ComponentProps<typeof DatePicker> = { weekStartsOn: 1, size: 'md' }
   * const component = mount(DatePicker, { target: document.body, props })
   * await unmount(component)
   * ```
   */
  interface Props {
    /** 选中日期（双向绑定） */
    value?: DateValue
    /** 最小可选日期 */
    minValue?: DateValue
    /** 最大可选日期 */
    maxValue?: DateValue
    /** 周起始日（0=周日，1=周一，默认 1） */
    weekStartsOn?: 0 | 1 | 2 | 3 | 4 | 5 | 6
    /** 自定义不可用日期判断函数 */
    isDateUnavailable?: (date: DateValue) => boolean
    /** 是否禁用 */
    disabled?: boolean
    /** 尺寸 */
    size?: Size
    /** 错误消息 */
    error?: FormText
    /** 无障碍名称；未提供时优先使用外层 FormField 标签。 */
    ariaLabel?: string
    /** 自定义类名 */
    class?: string
    /** 日期变更回调 */
    onchange?: (value: DateValue | undefined) => void
  }

  let {
    value = $bindable(),
    minValue,
    maxValue,
    weekStartsOn = 1,
    isDateUnavailable,
    disabled = false,
    size = 'md',
    error,
    ariaLabel,
    class: className = '',
    onchange,
    ...restProps
  }: Props & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  const field = getFormFieldContext()
  const uniqueId = $props.id()
  const messageId = `${uniqueId}-message`
  const localError = $derived(resolveFormText(error))
  const effectiveError = $derived(field?.error || localError)
  useControlFeedback(() => localError)
  const sizeClasses = $derived(getFormControlSizeClasses(size))
  let open = $state(false)
  let input = $state<HTMLDivElement | null>(null)
  let calendar: HTMLElement | null = $state(null)
  let openedFromSegment = $state(false)
  let skipFocusReturn = false

  /** 点击日期分段时保留输入焦点；图标由 Bits UI 切换日历。 */
  async function openCalendar(event: MouseEvent): Promise<void> {
    const target = event.target
    if (disabled || !(target instanceof Element) || target.closest('[data-calendar-trigger]'))
      return

    const segment = target.closest<HTMLElement>('[role="spinbutton"]')
    if (segment && open && !openedFromSegment) {
      // 先释放图标打开时的日历焦点约束，再从分段进入编辑。
      skipFocusReturn = true
      open = false
      await tick()
      if (disabled || !segment.isConnected)
        return
    }
    if (open)
      return

    skipFocusReturn = false
    openedFromSegment = segment !== null
    segment?.focus({ preventScroll: true })
    open = true
  }

  // 日历先处理 Escape，避免父弹窗在 Bits UI 的文档监听器之前关闭。
  function handleCalendarKeydown(event: KeyboardEvent): void {
    if (!open || event.key !== 'Escape')
      return

    event.preventDefault()
    event.stopPropagation()
    open = false
  }
</script>

<div {...dataAttributes} {@attach attachGlassPointer} class='fieldset w-full {className}' onkeydown={handleCalendarKeydown}>
  <BitsDatePicker.Root
    bind:value
    bind:open
    {minValue}
    {maxValue}
    {weekStartsOn}
    {isDateUnavailable}
    {disabled}
    onOpenChange={(nextOpen) => {
      if (nextOpen)
        openedFromSegment = false
    }}
    onValueChange={v => onchange?.(v)}
  >
    <BitsDatePicker.Input
      name={field?.name}
      bind:ref={input}
      onclick={openCalendar}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabel ? undefined : field?.labelId}
      aria-describedby={[
        field?.messageId,
        localError && !field?.error
          ? messageId
          : '',
      ].filter(Boolean).join(' ') || undefined}
      class={cn(
        'hai-control-surface flex w-full items-center gap-0.5 rounded-lg border bg-base-100 pr-2 transition-[border-color,box-shadow] duration-150',
        sizeClasses.control,
        effectiveError
          ? 'border-error/60 focus-within:ring-2 focus-within:ring-error/15'
          : 'border-base-content/15 hover:border-base-content/25 focus-within:border-primary/50 focus-within:ring-2 focus-within:ring-primary/10',
        disabled && 'cursor-not-allowed opacity-50',
      )}
    >
      {#snippet children({ segments })}
        {#each segments as { part, value: segValue }, index (`${part}-${index}`)}
          <BitsDatePicker.Segment
            {part}
            class='rounded px-0.5 py-0.5 tabular-nums focus:bg-primary focus:text-primary-content focus:outline-none data-[type=literal]:px-0 data-[type=literal]:text-base-content/50'
          >
            {segValue}
          </BitsDatePicker.Segment>
        {/each}
        <BitsDatePicker.Trigger data-calendar-trigger class='ml-auto btn btn-ghost btn-xs btn-circle'>
          <span class='icon-[tabler--calendar] size-4'></span>
        </BitsDatePicker.Trigger>
      {/snippet}
    </BitsDatePicker.Input>

    <BitsDatePicker.Content
      bind:ref={calendar}
      collisionPadding={8}
      class='hai-floating-surface z-50 max-h-[var(--bits-floating-available-height)] overflow-y-auto rounded-xl border border-base-content/10 bg-base-100 p-3 shadow-lg'
      sideOffset={10}
      trapFocus={!openedFromSegment}
      onOpenAutoFocus={(event) => {
        // 浮层定位前的默认聚焦会把长页面滚回顶部。只在当前日历内移动焦点。
        const day = calendar?.querySelector<HTMLElement>('[data-bits-day][data-focused]')
        if (openedFromSegment || day)
          event.preventDefault()
        if (!openedFromSegment)
          day?.focus({ preventScroll: true })
      }}
      onInteractOutside={(event) => {
        if (event.target instanceof Node && input?.contains(event.target)) {
          event.preventDefault()
          return
        }
        skipFocusReturn = openedFromSegment
      }}
      onCloseAutoFocus={(event) => {
        if (skipFocusReturn || (openedFromSegment && input?.contains(input.ownerDocument.activeElement)))
          event.preventDefault()
        skipFocusReturn = false
      }}
    >
      <BitsDatePicker.Calendar>
        {#snippet children({ months, weekdays })}
          <BitsDatePicker.Header class='flex items-center justify-between px-1 pb-3'>
            <BitsDatePicker.PrevButton class='btn btn-ghost btn-sm btn-circle'>
              <span class='icon-[tabler--chevron-left] size-4'></span>
            </BitsDatePicker.PrevButton>
            <BitsDatePicker.Heading class='text-sm font-semibold' />
            <BitsDatePicker.NextButton class='btn btn-ghost btn-sm btn-circle'>
              <span class='icon-[tabler--chevron-right] size-4'></span>
            </BitsDatePicker.NextButton>
          </BitsDatePicker.Header>

          {#each months as month (month.value.toString())}
            <BitsDatePicker.Grid class='w-full border-collapse'>
              <BitsDatePicker.GridHead>
                <BitsDatePicker.GridRow class='flex w-full'>
                  {#each weekdays as day, weekdayIndex (weekdayIndex)}
                    <BitsDatePicker.HeadCell class='w-9 text-center text-xs font-medium text-base-content/50'>
                      {day}
                    </BitsDatePicker.HeadCell>
                  {/each}
                </BitsDatePicker.GridRow>
              </BitsDatePicker.GridHead>

              <BitsDatePicker.GridBody>
                {#each month.weeks as weekDates, weekIndex (weekIndex)}
                  <BitsDatePicker.GridRow class='flex w-full'>
                    {#each weekDates as date (date.toString())}
                      <BitsDatePicker.Cell {date} month={month.value} class='p-0'>
                        <BitsDatePicker.Day class='inline-flex size-9 items-center justify-center rounded-lg text-sm transition-colors hover:bg-base-200 data-[selected]:bg-primary data-[selected]:text-primary-content data-[disabled]:opacity-30 data-[unavailable]:line-through data-[unavailable]:opacity-30 data-[outside-month]:text-base-content/30'>
                          {date.day}
                        </BitsDatePicker.Day>
                      </BitsDatePicker.Cell>
                    {/each}
                  </BitsDatePicker.GridRow>
                {/each}
              </BitsDatePicker.GridBody>
            </BitsDatePicker.Grid>
          {/each}
        {/snippet}
      </BitsDatePicker.Calendar>
    </BitsDatePicker.Content>
  </BitsDatePicker.Root>

  {#if localError && !field?.error}
    <p id={messageId} class='sr-only'>{localError}</p>
  {/if}
</div>
