<!--
  @component CronExpressionBuilder
  可视化编辑常用的五段 Cron 表达式，并保留自定义表达式输入。

  组件不负责 Cron 解析器校验或自然语言预览；宿主可通过 error 和回调接入自己的业务校验。
-->
<script lang='ts'>
  import type { DataAttributes } from '../../types.js'
  import type {
    CronBuilderMode,
    CronBuilderState,
    CronExpressionBuilderLabels,
    CronExpressionBuilderPreset,
    CronExpressionBuilderWeekdayOption,
    CronWeekdayValue,
  } from './cron-expression-builder-types.js'
  import { tick } from 'svelte'
  import { getFormFieldContext } from '../../internal/form-context.js'
  import { getUILocale, uiM } from '../../messages.js'
  import { getDataAttributes } from '../../utils.js'
  import {
    createDefaultCronBuilderState,
    CRON_BUILDER_WEEKDAY_ORDER,
    cronBuilderStateToExpression,
    cronExpressionToBuilderState,
  } from './cron-expression-builder.js'

  /**
   * CronExpressionBuilder 组件的属性契约；通过公开组件配置使用。
   *
   * @example
   * ```ts
   * import { mount, unmount } from 'svelte'
   * import { CronExpressionBuilder } from '@h-ai/ui'
   * const component = mount(CronExpressionBuilder, {
   *   target: document.body,
   *   props: { value: '0 10 * * *' },
   * })
   * await unmount(component)
   * ```
   */
  interface Props {
    id?: string
    name?: string
    value?: string
    disabled?: boolean
    required?: boolean
    error?: string
    /** 关联宿主提供的表单提示或错误文案 ID。 */
    describedBy?: string
    presets?: CronExpressionBuilderPreset[]
    labels?: Partial<CronExpressionBuilderLabels>
    weekdayOptions?: CronExpressionBuilderWeekdayOption[]
    onchange?: (value: string) => void
  }

  const uniqueId = $props.id()
  let {
    id = uniqueId,
    name,
    value = $bindable(''),
    disabled = false,
    required = false,
    error = '',
    describedBy,
    presets = [],
    labels: labelOverrides = {},
    weekdayOptions: customWeekdays,
    onchange,
    ...restProps
  }: Props & DataAttributes = $props()

  const field = getFormFieldContext()
  const dataAttributes = $derived(getDataAttributes(restProps))
  let builderState = $state<CronBuilderState>(createDefaultCronBuilderState())
  let lastSyncedValue = $state('')
  let panelOpen = $state(false)
  let rootElement: HTMLDivElement
  let manualInput: HTMLInputElement
  const panelId = `${uniqueId}-panel`
  const weekdayOptions = $derived.by(() => {
    if (customWeekdays)
      return customWeekdays
    const weekday = new Intl.DateTimeFormat(getUILocale(), { weekday: 'short', timeZone: 'UTC' })
    // 2024-01-07 是星期日，按 Cron 的星期值计算，避免受本机时区影响。
    return CRON_BUILDER_WEEKDAY_ORDER.map(value => ({
      value,
      label: weekday.format(Date.UTC(2024, 0, 7 + Number(value))),
    }))
  })

  const labels = $derived<CronExpressionBuilderLabels>({
    presets: uiM('schedule_input_cron_presets'),
    modeMinute: uiM('schedule_input_cron_mode_minute'),
    modeHour: uiM('schedule_input_cron_mode_hour'),
    modeDay: uiM('schedule_input_cron_mode_day'),
    modeWeek: uiM('schedule_input_cron_mode_week'),
    modeMonth: uiM('schedule_input_cron_mode_month'),
    modeCustom: uiM('schedule_input_cron_mode_custom'),
    fieldInterval: uiM('schedule_input_cron_field_interval'),
    fieldMinute: uiM('schedule_input_cron_field_minute'),
    fieldTime: uiM('schedule_input_cron_field_time'),
    fieldWeekdays: uiM('schedule_input_cron_field_weekdays'),
    fieldMonthDay: uiM('schedule_input_cron_field_month_day'),
    fieldExpression: uiM('schedule_input_cron_field_expression'),
    ...labelOverrides,
  })

  const modeOptions = $derived([
    { value: 'minute' as const, label: labels.modeMinute },
    { value: 'hour' as const, label: labels.modeHour },
    { value: 'day' as const, label: labels.modeDay },
    { value: 'week' as const, label: labels.modeWeek },
    { value: 'month' as const, label: labels.modeMonth },
    { value: 'custom' as const, label: labels.modeCustom },
  ])

  const activeExpression = $derived(value.trim())
  const manualExpressionValue = $derived(builderState.customExpression || activeExpression)

  $effect(() => {
    const normalized = value.trim()
    if (normalized === lastSyncedValue) {
      return
    }

    applyBuilderState(cronExpressionToBuilderState(normalized))
    lastSyncedValue = normalized
  })

  function applyBuilderState(nextState: CronBuilderState): void {
    builderState = {
      ...nextState,
      weekDays: ensureWeekDays(nextState.weekDays),
    }
  }

  function syncValue(nextValue: string): void {
    const normalized = nextValue.trim()
    value = normalized
    lastSyncedValue = normalized
    onchange?.(normalized)
  }

  function buildCurrentState(mode: CronBuilderMode = builderState.mode): CronBuilderState {
    return {
      ...builderState,
      mode,
      weekDays: ensureWeekDays(builderState.weekDays),
    }
  }

  function openConfigPanel(): void {
    if (disabled) {
      return
    }

    panelOpen = true
  }

  function closeOutside(event: Event): void {
    if (panelOpen && event.target instanceof Node && !rootElement.contains(event.target))
      panelOpen = false
  }

  function handleKeydown(event: KeyboardEvent): void {
    if (event.isComposing || !(event.target instanceof Node) || !rootElement.contains(event.target))
      return
    if (panelOpen && event.key === 'Escape') {
      event.preventDefault()
      manualInput.focus({ preventScroll: true })
      panelOpen = false
    }
    else if (event.key === 'ArrowDown' && event.target === manualInput) {
      event.preventDefault()
      openConfigPanel()
      void tick().then(() => rootElement?.querySelector<HTMLButtonElement>('[data-cron-mode][aria-pressed=true]')?.focus())
    }
  }

  /** 原生顶层保留表单归属和 Tab 顺序，同时避开祖先滚动区的裁剪。 */
  function positionPanel(panel: HTMLElement) {
    panel.showPopover?.()
    function position() {
      const rect = manualInput.getBoundingClientRect()
      const gap = 8
      const below = window.innerHeight - rect.bottom - gap * 2
      const above = rect.top - gap * 2
      const openUp = below < panel.scrollHeight + 2 && above > below
      panel.style.maxHeight = `${Math.max(0, openUp ? above : below)}px`
      panel.style.top = `${openUp
        ? rect.top - gap - panel.offsetHeight
        : rect.bottom + gap}px`
      panel.style.left = `${Math.max(gap, Math.min(rect.left, window.innerWidth - panel.offsetWidth - gap))}px`
    }
    position()
    const observer = typeof ResizeObserver === 'undefined'
      ? undefined
      : new ResizeObserver(position)
    observer?.observe(manualInput)
    observer?.observe(panel)
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
    }
  }

  function applyPreset(expression: string): void {
    if (disabled) {
      return
    }

    syncValue(expression)
    applyBuilderState(cronExpressionToBuilderState(expression))
    panelOpen = true
  }

  function activateMode(mode: CronBuilderMode): void {
    if (disabled) {
      return
    }

    if (mode === 'custom') {
      builderState = {
        ...builderState,
        mode,
      }
      syncValue(builderState.customExpression || activeExpression)
      return
    }

    builderState = buildCurrentState(mode)
    syncVisualExpression(mode)
  }

  function syncVisualExpression(mode: CronBuilderMode = builderState.mode): void {
    const nextState = buildCurrentState(mode)
    const nextExpression = cronBuilderStateToExpression(nextState)
    syncValue(nextExpression)
    applyBuilderState(cronExpressionToBuilderState(nextExpression))
  }

  function updateMinuteInterval(nextValue: string): void {
    builderState = {
      ...builderState,
      minuteInterval: normalizeNumber(nextValue, 1, 59, builderState.minuteInterval),
    }
    syncVisualExpression('minute')
  }

  function updateMinute(nextValue: string, mode: Extract<CronBuilderMode, 'hour' | 'day' | 'week' | 'month'>): void {
    builderState = {
      ...builderState,
      minute: normalizeNumber(nextValue, 0, 59, builderState.minute),
    }
    syncVisualExpression(mode)
  }

  function updateHour(nextValue: string, mode: Extract<CronBuilderMode, 'day' | 'week' | 'month'>): void {
    builderState = {
      ...builderState,
      hour: normalizeNumber(nextValue, 0, 23, builderState.hour),
    }
    syncVisualExpression(mode)
  }

  function updateMonthDay(nextValue: string): void {
    builderState = {
      ...builderState,
      monthDay: normalizeNumber(nextValue, 1, 31, builderState.monthDay),
    }
    syncVisualExpression('month')
  }

  function toggleWeekDay(day: CronWeekdayValue): void {
    const nextWeekDays = builderState.weekDays.includes(day)
      ? builderState.weekDays.filter(value => value !== day)
      : [...builderState.weekDays, day]

    builderState = {
      ...builderState,
      weekDays: ensureWeekDays(nextWeekDays),
    }
    syncVisualExpression('week')
  }

  function handleManualInput(event: Event): void {
    const nextValue = (event.currentTarget as HTMLInputElement).value
    syncValue(nextValue)
    applyBuilderState(cronExpressionToBuilderState(nextValue))
  }

  function isPresetActive(expression: string): boolean {
    return activeExpression === expression
  }

  function normalizeNumber(value: string, min: number, max: number, fallback: number): number {
    const parsed = Number.parseInt(value, 10)
    if (!Number.isFinite(parsed)) {
      return fallback
    }

    return Math.min(max, Math.max(min, parsed))
  }

  function ensureWeekDays(values: readonly CronWeekdayValue[]): CronWeekdayValue[] {
    const uniqueValues = weekdayOptions
      .map(option => option.value)
      .filter((optionValue, index, source) => source.indexOf(optionValue) === index)
      .filter(optionValue => values.includes(optionValue))

    return uniqueValues.length > 0
      ? uniqueValues
      : [weekdayOptions[0]?.value ?? '1']
  }
</script>

<svelte:document
  onpointerdown={closeOutside}
  onfocusin={closeOutside}
  onkeydown={handleKeydown}
/>

<div {...dataAttributes} bind:this={rootElement} class='task-cron-builder'>
  <input type='hidden' name={name ?? field?.name ?? 'cronExpression'} value={activeExpression} {disabled} />

  <div class='task-cron-builder__dropdown'>
    <div class='task-cron-builder__field'>
      <input
        bind:this={manualInput}
        {id}
        role='combobox'
        aria-expanded={panelOpen && !disabled}
        aria-haspopup='dialog'
        aria-controls={panelOpen && !disabled
          ? panelId
          : undefined}
        type='text'
        class={[
          'task-cron-builder__input',
          {
            'has-error': Boolean(error),
          },
        ]}
        data-cron-manual-input
        value={manualExpressionValue}
        placeholder='0 10 * * *'
        {required}
        disabled={disabled}
        aria-label={labels.fieldExpression}
        aria-invalid={Boolean(error)}
        aria-describedby={describedBy}
        onfocus={openConfigPanel}
        onclick={openConfigPanel}
        oninput={handleManualInput}
      />
    </div>

    {#if panelOpen && !disabled}
      <div {@attach positionPanel} id={panelId} class='task-cron-builder__config-panel hai-floating-surface'
           popover='manual' role='dialog' aria-label={labels.fieldExpression} data-cron-config-panel>
        {#if presets.length > 0}
          <section class='task-cron-builder__section'>
            <span class='task-cron-builder__caption'>{labels.presets}</span>
            <div class='task-cron-builder__preset-list'>
              {#each presets as preset (preset.expression)}
                <button
                  type='button'
                  class={[
                    'task-cron-builder__preset',
                    {
                      'is-active': isPresetActive(preset.expression),
                    },
                  ]}
                  data-cron-preset={preset.expression}
                  aria-pressed={isPresetActive(preset.expression)}
                  disabled={disabled}
                  title={preset.description || preset.label}
                  onclick={() => applyPreset(preset.expression)}
                >
                  {preset.label}
                </button>
              {/each}
            </div>
          </section>
        {/if}

        <section class='task-cron-builder__section'>
          <div class='task-cron-builder__mode-list' role='group' aria-label={labels.fieldExpression}>
            {#each modeOptions as option (option.value)}
              <button
                type='button'
                class={[
                  'task-cron-builder__mode',
                  { 'is-active': builderState.mode === option.value },
                ]}
                data-cron-mode={option.value}
                aria-pressed={builderState.mode === option.value}
                disabled={disabled}
                onclick={() => activateMode(option.value)}
              >
                {option.label}
              </button>
            {/each}
          </div>

          <div class='task-cron-builder__controls'>
            {#if builderState.mode === 'week'}
              <div class='task-cron-builder__field task-cron-builder__field--stacked'>
                <span class='task-cron-builder__label'>{labels.fieldWeekdays}</span>
                <div class='task-cron-builder__weekday-list'>
                  {#each weekdayOptions as option (option.value)}
                    <label class='task-cron-builder__weekday'>
                      <input
                        type='checkbox'
                        data-cron-weekday={option.value}
                        checked={builderState.weekDays.includes(option.value)}
                        disabled={disabled}
                        onchange={() => toggleWeekDay(option.value)}
                      />
                      <span>{option.label}</span>
                    </label>
                  {/each}
                </div>
              </div>
            {/if}

            {#if builderState.mode === 'minute'}
              <div class='task-cron-builder__field task-cron-builder__field--compact'>
                <label class='task-cron-builder__label' for={`${id}-interval`}>{labels.fieldInterval}</label>
                <input
                  id={`${id}-interval`}
                  type='number'
                  min='1'
                  max='59'
                  class='task-cron-builder__input'
                  value={builderState.minuteInterval}
                  disabled={disabled}
                  onchange={event => updateMinuteInterval((event.currentTarget as HTMLInputElement).value)}
                />
              </div>
            {/if}

            {#if builderState.mode === 'hour'}
              <div class='task-cron-builder__field task-cron-builder__field--compact'>
                <label class='task-cron-builder__label' for={`${id}-hour-minute`}>{labels.fieldMinute}</label>
                <input
                  id={`${id}-hour-minute`}
                  type='number'
                  min='0'
                  max='59'
                  class='task-cron-builder__input'
                  value={String(builderState.minute).padStart(2, '0')}
                  disabled={disabled}
                  onchange={event => updateMinute((event.currentTarget as HTMLInputElement).value, 'hour')}
                />
              </div>
            {/if}

            {#if builderState.mode === 'day' || builderState.mode === 'week' || builderState.mode === 'month'}
              <div class='task-cron-builder__field-grid'>
                {#if builderState.mode === 'month'}
                  <div class='task-cron-builder__field task-cron-builder__field--compact'>
                    <label class='task-cron-builder__label' for={`${id}-month-day`}>{labels.fieldMonthDay}</label>
                    <input
                      id={`${id}-month-day`}
                      type='number'
                      min='1'
                      max='31'
                      class='task-cron-builder__input'
                      value={builderState.monthDay}
                      disabled={disabled}
                      onchange={event => updateMonthDay((event.currentTarget as HTMLInputElement).value)}
                    />
                  </div>
                {/if}

                <div class='task-cron-builder__field task-cron-builder__field--compact'>
                  <label class='task-cron-builder__label' for={`${id}-hour`}>{labels.fieldTime}</label>
                  <div class='task-cron-builder__time-grid'>
                    <input
                      aria-label={uiM('schedule_input_hour')}
                      id={`${id}-hour`}
                      type='number'
                      min='0'
                      max='23'
                      class='task-cron-builder__input'
                      value={String(builderState.hour).padStart(2, '0')}
                      disabled={disabled}
                      onchange={event => updateHour(
                        (event.currentTarget as HTMLInputElement).value,
                        builderState.mode === 'day'
                          ? 'day'
                          : builderState.mode === 'week'
                          ? 'week'
                          : 'month',
                      )}
                    />
                    <span class='task-cron-builder__time-separator'>:</span>
                    <input
                      aria-label={labels.fieldMinute}
                      id={`${id}-minute`}
                      type='number'
                      min='0'
                      max='59'
                      class='task-cron-builder__input'
                      value={String(builderState.minute).padStart(2, '0')}
                      disabled={disabled}
                      onchange={event => updateMinute(
                        (event.currentTarget as HTMLInputElement).value,
                        builderState.mode === 'day'
                          ? 'day'
                          : builderState.mode === 'week'
                          ? 'week'
                          : 'month',
                      )}
                    />
                  </div>
                </div>
              </div>
            {/if}
          </div>
        </section>
      </div>
    {/if}
  </div>
</div>

<style>
  .task-cron-builder,
  .task-cron-builder__dropdown {
    position: relative;
    min-width: 0;
  }

  .task-cron-builder__field,
  .task-cron-builder__section,
  .task-cron-builder__controls,
  .task-cron-builder__config-panel {
    display: grid;
    min-width: 0;
    grid-template-columns: minmax(0, 1fr);
    gap: var(--hai-spacing-sm, .5rem);
    overflow-wrap: anywhere;
  }

  .task-cron-builder__label,
  .task-cron-builder__caption {
    color: color-mix(in oklab, var(--color-base-content) 75%, transparent);
    font-size: .8125rem;
    font-weight: 600;
    line-height: 1.5;
  }

  .task-cron-builder__input {
    width: 100%;
    min-width: 0;
    min-height: 2.5rem;
    padding-inline: .75rem;
    border: 1px solid color-mix(in oklab, var(--color-base-content) 17%, transparent);
    border-radius: var(--radius-field, .5rem);
    background: var(--color-base-100);
    color: var(--color-base-content);
    font-size: .875rem;
    font-variant-numeric: tabular-nums;
    line-height: 1.5;
  }

  [data-cron-manual-input] {
    font-family: var(--font-mono, monospace);
  }

  .task-cron-builder__input:focus {
    outline: none;
    border-color: var(--hai-focus-color, var(--color-primary));
    box-shadow: 0 0 0 3px color-mix(in oklab, var(--hai-focus-color, var(--color-primary)) 14%, transparent);
  }

  .task-cron-builder__input.has-error {
    border-color: var(--color-error);
  }

  .task-cron-builder__input:disabled {
    cursor: not-allowed;
    background: var(--color-base-200);
    opacity: .65;
  }

  .task-cron-builder__config-panel {
    position: fixed;
    inset: auto;
    margin: 0;
    width: min(32rem, calc(100vw - 1rem));
    z-index: var(--hai-z-dropdown, 1000);
    container: cron-panel / inline-size;
    gap: 1rem;
    padding: clamp(.75rem, 2vw, 1.25rem);
    overflow-y: auto;
    color: var(--color-base-content);
    border: 1px solid color-mix(in oklab, var(--color-base-content) 12%, transparent);
    border-radius: var(--radius-box, .875rem);
    background: var(--color-base-100);
    box-shadow: var(--shadow-float, 0 8px 28px color-mix(in oklab, var(--color-base-content) 10%, transparent));
  }

  .task-cron-builder__section + .task-cron-builder__section {
    border-top: 1px solid var(--color-base-300);
    padding-top: 1rem;
  }

  .task-cron-builder__controls:not(:empty) {
    margin-top: .5rem;
    gap: 1rem;
  }

  .task-cron-builder__preset-list {
    display: flex;
    flex-wrap: wrap;
    gap: .5rem;
  }

  .task-cron-builder__mode-list,
  .task-cron-builder__weekday-list {
    display: grid;
    gap: .375rem;
  }

  .task-cron-builder__mode-list {
    grid-template-columns: repeat(3, minmax(0, 1fr));
    padding: .25rem;
    background: var(--color-base-200);
    border-radius: calc(var(--radius-field, .5rem) + .25rem);
  }

  .task-cron-builder__weekday-list {
    grid-template-columns: repeat(7, minmax(0, 1fr));
  }

  .task-cron-builder__preset,
  .task-cron-builder__mode,
  .task-cron-builder__weekday {
    min-width: 0;
    max-width: 100%;
    min-height: 2.25rem;
    padding: .375rem .625rem;
    border: 1px solid color-mix(in oklab, var(--color-base-content) 14%, transparent);
    border-radius: var(--radius-field, .5rem);
    color: color-mix(in oklab, var(--color-base-content) 82%, transparent);
    font-size: .8125rem;
    line-height: 1.4;
    font-weight: 500;
    cursor: pointer;
  }

  .task-cron-builder__mode {
    border-color: transparent;
    padding-inline: .375rem;
  }

  .task-cron-builder__weekday {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: .25rem;
    padding-inline: .125rem;
  }

  .task-cron-builder__weekday input {
    flex: none;
    margin: 0;
    accent-color: var(--color-primary);
  }

  .task-cron-builder__preset:hover,
  .task-cron-builder__mode:hover,
  .task-cron-builder__weekday:hover {
    background: color-mix(in oklab, var(--color-primary) 6%, transparent);
    color: color-mix(in oklab, var(--color-primary) 65%, var(--color-base-content));
  }

  .task-cron-builder__preset.is-active,
  .task-cron-builder__weekday:has(:checked) {
    border-color: color-mix(in oklab, var(--color-primary) 44%, transparent);
    background: color-mix(in oklab, var(--color-primary) 8%, var(--color-base-100));
    color: color-mix(in oklab, var(--color-primary) 65%, var(--color-base-content));
  }

  .task-cron-builder__mode.is-active {
    background: var(--color-base-100);
    color: color-mix(in oklab, var(--color-primary) 65%, var(--color-base-content));
    font-weight: 600;
    box-shadow: var(--shadow-soft);
  }

  .task-cron-builder__preset:focus-visible,
  .task-cron-builder__mode:focus-visible,
  .task-cron-builder__weekday:has(:focus-visible) {
    outline: 2px solid var(--hai-focus-color, var(--color-primary));
    outline-offset: 1px;
  }

  .task-cron-builder__field-grid {
    display: grid;
    gap: 1rem;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
  }

  .task-cron-builder__time-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    gap: .5rem;
    align-items: center;
    max-width: 15rem;
  }

  .task-cron-builder__time-grid input {
    text-align: center;
    font-variant-numeric: tabular-nums;
  }

  .task-cron-builder__time-separator {
    color: color-mix(in oklab, var(--color-base-content) 55%, transparent);
    font-weight: 600;
  }

  @container cron-panel (max-width: 26rem) {
    .task-cron-builder__weekday-list { grid-template-columns: repeat(4, minmax(0, 1fr)); }
  }

  @container cron-panel (max-width: 20rem) {
    .task-cron-builder__mode-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .task-cron-builder__weekday-list { grid-template-columns: repeat(auto-fit, minmax(min(100%, 3.5rem), 1fr)); }
  }

  @container cron-panel (max-width: 13rem) {
    .task-cron-builder__mode-list { grid-template-columns: minmax(0, 1fr); }
    .task-cron-builder__input { padding-inline: .375rem; }
  }

  @media (pointer: coarse) {
    .task-cron-builder__input,
    .task-cron-builder__mode,
    .task-cron-builder__preset,
    .task-cron-builder__weekday {
      min-height: var(--hai-touch-target-min, 44px);
    }
  }
</style>
