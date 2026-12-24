<!--
  @component CrudEditPanel
  CRUD 编辑/新建表单组件，支持抽屉（drawer）与弹窗（modal）两种展示形式

  使用 Svelte 5 Runes ($props, $state, $derived)
  使用 compounds/primitives 组件：Drawer, Modal, FormField, Input, Select, Textarea, Checkbox, Button

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { CrudEditPanel } from '@h-ai/ui'
  const props: ComponentProps<typeof CrudEditPanel> = { open: true, mode: 'edit', title: '编辑用户', fields: [{ id: 'email', label: '邮箱', type: 'email' }], formData: { email: 'ada@example.com' } }
  const component = mount(CrudEditPanel, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { DataAttributes, FormLayoutOptions, Size } from '../../../types.js'
  import type { PasswordPolicy } from '../types.js'
  import type { CrudFieldDef } from './crud-controller.svelte.js'
  import type { CrudDensity, CrudFormVariant } from './crud-types.js'
  import { tick } from 'svelte'
  import { resolveFormText as resolveText } from '../../../internal/form-validation.svelte.js'
  import { uiM } from '../../../messages.js'
  import { useToastFeedback } from '../../../toast.svelte.js'
  import { getDataAttributes } from '../../../utils.js'
  import Drawer from '../../compounds/Drawer.svelte'
  import FormField from '../../compounds/FormField.svelte'
  import FormLayout from '../../compounds/FormLayout.svelte'
  import Modal from '../../compounds/Modal.svelte'
  import Button from '../../primitives/Button.svelte'
  import Checkbox from '../../primitives/Checkbox.svelte'
  import Input from '../../primitives/Input.svelte'
  import Select from '../../primitives/Select.svelte'
  import Textarea from '../../primitives/Textarea.svelte'
  import { passwordPolicyError, passwordPolicyHint } from '../iam/password-utils.js'
  import { getCrudValidationIssue } from './crud-form-validation.js'

  let {
    open = $bindable(false),
    mode = 'create' as 'create' | 'edit',
    fields = [],
    formData = $bindable<Record<string, unknown>>({}),
    density = 'normal' as CrudDensity,
    title = '',
    variant = 'drawer' as CrudFormVariant,
    size = '2xl' as Size,
    drawerWidth,
    drawerResizable = true,
    drawerWidthStorageKey,
    modalSize = '2xl' as Size | 'full',
    modalWidth,
    modalHeight,
    submitting = false,
    columns = 1,
    labelPosition = 'top',
    labelWidth = '8rem',
    errorDisplay,
    passwordPolicy,
    error = '',
    onsubmit,
    onclose,
    editFormExtra,
    editingItem = null,
    class: className = '',
    ...restProps
  }: {
    open?: boolean
    mode?: 'create' | 'edit'
    fields?: CrudFieldDef[]
    formData?: Record<string, unknown>
    density?: CrudDensity
    title?: string
    /** 密码输入的公开策略，空值由 required 控制。 */
    passwordPolicy?: PasswordPolicy
    variant?: CrudFormVariant
    size?: Size
    drawerWidth?: string
    drawerResizable?: boolean
    drawerWidthStorageKey?: string
    modalSize?: Size | 'full'
    modalWidth?: string
    modalHeight?: string
    submitting?: boolean
    error?: string
    /** 只接收当前表单声明且可写的字段；编辑时不提交 readonly 字段。 */
    onsubmit?: (data: Record<string, unknown>) => Promise<void>
    onclose?: () => void
    editFormExtra?: Snippet<[Record<string, unknown> | null, 'create' | 'edit']>
    editingItem?: Record<string, unknown> | null
    class?: string
  } & FormLayoutOptions & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  const panelId = $props.id()
  let formElement: HTMLFormElement | undefined = $state()
  let attempted = $state(false)
  let touched = $state<Record<string, boolean>>({})
  let edited = $state<Record<string, boolean>>({})
  $effect(() => {
    if (!open) {
      attempted = false
      touched = {}
      edited = {}
    }
  })
  function resolveOptions(options?: CrudFieldDef['options']): Array<{ label: string, value: string | number | boolean }> {
    if (!options)
      return []
    return typeof options === 'function'
      ? options()
      : options
  }

  const sortedFields = $derived(
    [...fields].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)),
  )
  const fieldErrors = $derived.by(() => {
    const errors: Record<string, string> = {}
    for (const field of sortedFields) {
      if ((!attempted && !touched[field.id]) || (mode === 'edit' && field.readonly))
        continue
      const value = formData[field.id]
      const issue = getCrudValidationIssue(field, value)
      if (issue) {
        errors[field.id] = field.validation?.message
          ? resolveText(field.validation.message)
          : uiM(issue.key, issue.params)
        continue
      }
      const policyIssue = field.type === 'password' && passwordPolicy && typeof value === 'string' && value.length
        ? passwordPolicyError(value, passwordPolicy)
        : ''
      const message = policyIssue || field.validation?.validate?.(value, formData)
      if (message)
        errors[field.id] = message
    }
    return errors
  })

  const isCompact = $derived(density === 'compact')
  const controlSize = $derived(isCompact ? 'xs' : 'sm')
  const extraClass = $derived(isCompact ? 'border-t border-base-content/5 pt-3' : 'border-t border-base-content/5 pt-4')
  const multiSelectTextClass = $derived(isCompact ? 'text-xs text-base-content' : 'text-sm text-base-content')
  function fieldHint(field: CrudFieldDef) {
    const hint = field.hint
      ? resolveText(field.hint)
      : ''
    if (passwordPolicy && field.type === 'password') {
      return [
        hint,
        passwordPolicyHint(passwordPolicy),
      ].filter(Boolean).join(' · ')
    }
    return hint
  }

  function handleClose() {
    open = false
    onclose?.()
  }

  async function handleSubmit(e: Event) {
    e.preventDefault()
    if (submitting)
      return
    attempted = true
    if (Object.keys(fieldErrors).length) {
      await tick()
      formElement?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
      return
    }
    // 列表记录还包含主键、关联展示值和审计字段，不能随编辑请求回传。
    const keys = sortedFields
      .filter(field => mode !== 'edit' || !field.readonly)
      .flatMap(field => field.type === 'date-range'
        ? [field.id, field.startKey ?? `${field.id}Start`, field.endKey ?? `${field.id}End`]
        : [field.id])
    const data = Object.fromEntries(keys.filter(key => Object.hasOwn(formData, key)).map(key => [key, formData[key]]))
    await onsubmit?.(data)
  }

  function inputText(field: CrudFieldDef, value: unknown) {
    if (field.type !== 'datetime' || !value)
      return String(value ?? '')
    if (typeof value === 'string' && !value.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(value))
      return value
    const date = value instanceof Date
      ? value
      : new Date(String(value))
    if (Number.isNaN(date.getTime()))
      return ''
    return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
  }

  function getInputType(fieldType: string): 'email' | 'url' | 'tel' | 'password' | 'number' | 'datetime-local' | 'text' {
    switch (fieldType) {
      case 'email': return 'email'
      case 'url': return 'url'
      case 'tel': return 'tel'
      case 'password': return 'password'
      case 'number': return 'number'
      case 'datetime': return 'datetime-local'
      default: return 'text'
    }
  }

  function updateField(fieldId: string, value: unknown) {
    edited = { ...edited, [fieldId]: true }
    formData = { ...formData, [fieldId]: value }
  }

  function handleFieldBlur(event: FocusEvent) {
    if (!(event.target instanceof HTMLElement))
      return
    const field = event.target.closest<HTMLElement>('[data-field]')
    if (!field?.dataset.field || (event.relatedTarget instanceof Node && field.contains(event.relatedTarget)))
      return
    const fieldId = field.dataset.field
    const value = formData[fieldId]
    // 默认焦点离开未输入空字段时保持操作位置；提交仍统一验证全部字段。
    if (!attempted && !edited[fieldId] && (value === undefined || value === null || value === '' || value === false || (Array.isArray(value) && value.length === 0)))
      return
    touched = { ...touched, [fieldId]: true }
  }

  function toggleMultiSelect(fieldId: string, optValue: string | number | boolean) {
    const current = (formData[fieldId] as Array<string | number | boolean>) ?? []
    const strVal = String(optValue)
    if (current.map(String).includes(strVal)) {
      updateField(fieldId, current.filter(v => String(v) !== strVal))
    }
    else {
      updateField(fieldId, [...current, optValue])
    }
  }
  useToastFeedback(() => open ? error : '')
</script>

{#snippet formFields()}
  <FormLayout {errorDisplay} {columns} {labelPosition} {labelWidth} class={isCompact ? '[--hai-form-gap:1rem]' : '[--hai-form-gap:1.125rem]'}>
    {#each sortedFields as field (field.id)}
      {@const isReadonly = field.readonly && mode === 'edit'}
      {@const isRequired = field.validation?.required}
      {@const fieldValue = formData[field.id]}
      {@const placeholder = field.placeholder
        ? resolveText(field.placeholder)
        : ''}
      {@const controlId = `${panelId}-${field.id}`}
      <FormField
        for={controlId}
        label={resolveText(field.label)}
        required={isRequired}
        error={fieldErrors[field.id]}
        hint={fieldHint(field)}
        colSpan={field.colSpan ?? ([
          'textarea',
          'multi-select',
          'date-range',
          'custom',
        ].includes(field.type)
          ? 2
          : 'auto')}
        data-field={field.id}
      >

        {#if field.type === 'textarea'}
          <Textarea
            id={controlId}
            name={field.id}
            size={controlSize}
            value={String(fieldValue ?? '')}
            {placeholder}
            disabled={submitting || isReadonly}
            required={isRequired}
            minlength={field.validation?.min}
            maxlength={field.validation?.max}
            oninput={e => updateField(field.id, (e.target as HTMLTextAreaElement).value)}
          />

        {:else if field.type === 'select' || field.type === 'radio'}
          {@const opts = resolveOptions(field.options)}
          <Select
            id={controlId}
            name={field.id}
            required={isRequired}
            size={controlSize}
            value={String(fieldValue ?? '')}
            disabled={submitting || isReadonly}
            options={[
              ...(isRequired
                ? []
                : [
                  { value: '', label: placeholder || uiM('crud_filter_all') },
                ]),
              ...opts.map(opt => ({
                value: String(opt.value),
                label: opt.label,
              })),
            ]}
            onchange={value => updateField(field.id, opts.find(opt => String(opt.value) === value)?.value ?? value)}
          />

        {:else if field.type === 'multi-select'}
          {@const opts = resolveOptions(field.options)}
          {@const selectedValues = ((fieldValue ?? []) as Array<string | number | boolean>).map(String)}
          <div id={controlId} role='group' tabindex='-1' aria-label={resolveText(field.label)} class='hai-crud-options' data-form-wide>
            {#each opts as opt (String(opt.value))}
              <div class='flex min-w-0 items-center'>
                <Checkbox
                  label={opt.label}
                  class='size-4 shrink-0 rounded'
                  size={controlSize}
                  checked={selectedValues.includes(String(opt.value))}
                  onchange={() => toggleMultiSelect(field.id, opt.value)}
                  disabled={submitting || isReadonly}
                />
              </div>
            {/each}
            {#if opts.length === 0}
              <span class={multiSelectTextClass}>{uiM('crud_no_data')}</span>
            {/if}
          </div>

        {:else if field.type === 'boolean' || field.type === 'checkbox'}
          <Checkbox
            id={controlId}
            size={controlSize}
            checked={Boolean(fieldValue)}
            onchange={(checked: boolean) => updateField(field.id, checked)}
            disabled={submitting || isReadonly}
          />

        {:else}
          <Input
            id={controlId}
            name={field.id}
            type={getInputType(field.type)}
            size={controlSize}
            value={inputText(field, fieldValue)}
            {placeholder}
            disabled={submitting || isReadonly}
            required={isRequired}
            pattern={field.validation?.pattern}
            minlength={field.type !== 'number'
              ? field.validation?.min
              : undefined}
            maxlength={field.type !== 'number'
              ? field.validation?.max
              : undefined}
            min={field.type === 'number'
              ? field.validation?.min
              : undefined}
            max={field.type === 'number'
              ? field.validation?.max
              : undefined}
            oninput={e => updateField(field.id, field.type === 'number' && e.currentTarget.value !== ''
              ? Number(e.currentTarget.value)
              : e.currentTarget.value)}
          />
        {/if}
      </FormField>
    {/each}

    {#if editFormExtra}
      <div class={extraClass}>
        {@render editFormExtra(editingItem, mode)}
      </div>
    {/if}
  </FormLayout>
{/snippet}

{#snippet footerActions()}
  <Button variant='outline' class='min-h-9 min-w-18 border-base-content/15 shadow-none' size='sm' onclick={handleClose} disabled={submitting}>
    {uiM('crud_cancel')}
  </Button>
  <Button variant='primary' class='min-h-9 min-w-18 shadow-none' size='sm' type='submit' form={panelId} submitHint disabled={submitting}>
    {#if submitting}
      <span class='loading loading-spinner loading-xs mr-2'></span>
    {/if}
    {mode === 'create'
      ? uiM('crud_create')
      : uiM('crud_save')}
  </Button>
{/snippet}

{#if variant === 'modal'}
  <Modal
    {...dataAttributes}
    bind:open
    class='hai-crud-editor {className}'
    {title}
    bodyClass='hai-crud-editor-body'
    size={modalSize}
    width={modalWidth}
    height={modalHeight}
    closeOnBackdrop={false}
    closeOnEscape={!submitting}
    showClose={!submitting}
    onclose={handleClose}
  >
    <form id={panelId} bind:this={formElement} novalidate onsubmit={handleSubmit} onfocusout={handleFieldBlur}>
      {@render formFields()}
    </form>

    {#snippet footer()}
      {@render footerActions()}
    {/snippet}
  </Modal>
{:else}
  <Drawer
    {...dataAttributes}
    bind:open
    {title}
    class='hai-crud-editor {className}'
    position='right'
    {size}
    width={drawerWidth}
    resizable={drawerResizable}
    widthStorageKey={drawerWidthStorageKey}
    onclose={handleClose}
    closeOnBackdrop={false}
    closeOnEscape={!submitting}
    showClose={!submitting}
  >
    <form id={panelId} bind:this={formElement} novalidate onsubmit={handleSubmit} onfocusout={handleFieldBlur}>
      {@render formFields()}
    </form>

    {#snippet footer()}
      {@render footerActions()}
    {/snippet}
  </Drawer>
{/if}

<style>
  /* 弹窗和抽屉共用侧边距、分隔线和操作区高度。仅调整 CRUD 表单。 */
  :global(.hai-crud-editor) {
    --crud-gutter: clamp(1rem, 4vw, 1.5rem);
    --crud-rule: color-mix(in oklab, var(--color-base-content) 10%, transparent);
    --hai-modal-radius: .75rem;
    background-color: var(--color-base-100);
  }

  :global(.hai-crud-editor.hai-drawer-panel[data-safe-area='true']) {
    padding: env(safe-area-inset-top, 0px) env(safe-area-inset-right, 0px) env(safe-area-inset-bottom, 0px) env(safe-area-inset-left, 0px);
  }

  :global(.hai-crud-editor > :is(.hai-modal__header, .hai-drawer-header)) {
    margin: 0;
    align-items: center;
    padding: .875rem var(--crud-gutter);
    border-bottom: 1px solid var(--crud-rule);
    box-shadow: none;
  }

  :global(.hai-crud-editor > .hai-modal__header .hai-modal__close) {
    width: 2rem;
    height: 2rem;
    color: var(--color-base-content);
    background: transparent;
  }
  :global(.hai-crud-editor > .hai-modal__header .hai-modal__close:hover) {
    background: color-mix(in oklab, var(--color-base-content) 6%, transparent);
    transform: none;
  }
  :global(.hai-crud-editor > .hai-modal__header .hai-modal__close-icon) { width: 1.25rem; height: 1.25rem; }
  @media (pointer: coarse) {
    :global(.hai-crud-editor > .hai-modal__header .hai-modal__close) {
      width: var(--hai-touch-target-min, 44px);
      height: var(--hai-touch-target-min, 44px);
    }
  }

  :global(.hai-crud-editor > :is(.hai-modal__header, .hai-drawer-header) h3) {
    font-size: 1.0625rem;
    font-weight: 600;
    line-height: 1.5;
    overflow-wrap: anywhere;
  }

  :global(.hai-crud-editor > :is(.hai-crud-editor-body, .hai-drawer-body)) {
    margin: 0;
    padding: 1.25rem var(--crud-gutter);
    scroll-padding-block: 1rem;
  }

  :global(.hai-crud-editor > :is(.hai-modal__footer, .hai-drawer-actions)) {
    margin: 0;
    padding: .875rem var(--crud-gutter);
    border-top: 1px solid var(--crud-rule);
    box-shadow: none;
    background: transparent;
  }

  :global(.hai-crud-editor > .hai-modal__footer > div) { gap: .5rem; flex-wrap: wrap; }

  .hai-crud-options {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
    max-height: 12rem;
    overflow-y: auto;
    gap: .25rem .875rem;
    padding-block: .125rem;
  }
  .hai-crud-options :global(label) {
    font-size: .8125rem;
    color: var(--color-base-content);
    min-height: 1.75rem;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  @media (pointer: coarse) {
    .hai-crud-options :global(label) { min-height: var(--hai-touch-target-min, 44px); }
  }
  @media (max-height: 30rem) {
    :global(.hai-crud-editor > :is(.hai-modal__header, .hai-drawer-header, .hai-modal__footer, .hai-drawer-actions)) {
      padding-block: .5rem;
    }
  }
</style>
