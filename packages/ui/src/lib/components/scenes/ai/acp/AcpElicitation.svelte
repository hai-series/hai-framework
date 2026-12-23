<!--
  @component AcpElicitation
  展示宿主提供的 ACP 表单字段，或在用户同意后打开安全的外部页面。

  @example
  ```svelte
  <script lang="ts">
    import { AcpElicitation } from '@h-ai/ui/components/scenes/ai/index'
    import type { AcpElicitationResponse } from '@h-ai/ui/components/scenes/ai/index'
    let response = $state<AcpElicitationResponse>()
  </script>
  <AcpElicitation agentName="Agent" request={{ id: 'one', mode: 'form', message: '请输入分支名', fields: [{ type: 'string', name: 'branch', label: '分支名', required: true }] }} onrespond={value => { response = value }} />
  ```
-->
<script lang='ts'>
  import type { DataAttributes } from '../../../../types.js'
  import type { AcpElicitationRequest, AcpElicitationResponse, AcpElicitationValue } from './acp-types.js'
  import { uiM } from '../../../../messages.js'
  import { getDataAttributes } from '../../../../utils.js'
  import Button from '../../../primitives/Button.svelte'

  /**
   * 显示需要用户回应的请求。数据属性透传到请求区块。
   * @example 模块内部上下文
   * ```ts
   * function requestProps(request: AcpElicitationRequest, onrespond: Props['onrespond']): Props {
   *   return { request, onrespond, 'data-testid': 'agent-input-request' }
   * }
   * ```
   */
  interface Props extends DataAttributes {
    agentName?: string
    request: AcpElicitationRequest
    onrespond: (response: AcpElicitationResponse) => void
    validateUrl?: (url: string) => boolean
    onopenurl?: (url: string) => void | boolean | Promise<void | boolean>
    pending?: boolean
    disabled?: boolean
  }

  const {
    agentName,
    request,
    onrespond,
    validateUrl,
    onopenurl,
    pending = false,
    disabled = false,
    ...restProps
  }: Props = $props()
  const dataAttributes = $derived(getDataAttributes(restProps))

  let opening = $state(false)
  let failed = $state<string>()
  const titleId = $props.id()
  const dateTimePattern = String.raw`\d{4}-\d{2}-\d{2}[Tt]\d{2}:\d{2}:\d{2}(\.\d+)?([Zz]|(\+|-)\d{2}:\d{2})`
  const target = $derived(request.mode === 'url'
    ? safeExternalUrl(request.url)
    : undefined)

  function safeExternalUrl(value: string) {
    try {
      const url = new URL(value)
      if (url.protocol === 'https:' && !url.username && !url.password && (!validateUrl || validateUrl(url.href) === true))
        return url
    }
    catch { /* 无法解析的 URL 只显示错误信息。 */ }
    return undefined
  }

  async function openTarget() {
    if (!target || !onopenurl || pending || disabled || opening)
      return
    const { id } = request
    const href = target.href
    opening = true
    failed = undefined
    try {
      const opened = await onopenurl(href)
      if (opened === false)
        failed = id
      else if (request.id === id && target?.href === href && !disabled && !pending)
        onrespond({ action: 'accept' })
    }
    catch {
      failed = id
    }
    finally {
      opening = false
    }
  }

  function submit(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
    event.preventDefault()
    if (disabled || pending || request.mode !== 'form')
      return

    const form = event.currentTarget
    if (!HTMLFormElement.prototype.reportValidity.call(form))
      return

    const values = new FormData(form)
    const content = Object.fromEntries(request.fields.flatMap((field): [string, AcpElicitationValue][] => {
      if (field.type === 'multi-select') {
        const selected = values.getAll(field.name).flatMap((value) => {
          const choice = field.choices[Number(value)]
          return choice
            ? [choice.value]
            : []
        })
        return selected.length || field.required
          ? [
            [field.name, selected],
          ]
          : []
      }

      const value = values.get(field.name)
      if (typeof value !== 'string' || (!value && !field.required))
        return []
      if (field.type === 'number' || field.type === 'integer') {
        return [
          [
            field.name,
            Number(value),
          ],
        ]
      }
      if (field.type === 'boolean') {
        return [
          [field.name, value === 'true'],
        ]
      }
      if (field.type === 'select') {
        const choice = field.choices[Number(value)]
        return choice
          ? [
            [field.name, choice.value],
          ]
          : []
      }
      return [
        [field.name, value],
      ]
    }))
    // 等待回执或交付失败时，控件不再保留已提交的敏感值。
    for (const control of form.querySelectorAll<HTMLInputElement>('input[type="password"]'))
      control.value = ''
    onrespond({ action: 'accept', content })
  }

  function limitChoices(control: HTMLSelectElement, initial: { min: number, max: number, required: boolean }) {
    let limits = initial
    function validate() {
      const { min, max, required } = limits
      const count = control.selectedOptions.length
      control.setCustomValidity((count === 0 && !required) || (count >= min && count <= max)
        ? ''
        : uiM('acp_elicitation_selection_count', { min, max }))
    }
    control.addEventListener('change', validate)
    validate()
    return {
      update(next: typeof initial) {
        limits = next
        validate()
      },
      destroy() {
        control.removeEventListener('change', validate)
      },
    }
  }
</script>

<section aria-labelledby={titleId} aria-busy={pending} class='grid min-w-0 gap-2 rounded-box border border-base-300 p-3' {...dataAttributes}>
  <h3 id={titleId} class='text-sm font-semibold'>{agentName
    ? uiM('acp_elicitation_agent', { name: agentName })
    : uiM('acp_elicitation')}</h3>
  <p class='text-sm break-words whitespace-pre-wrap'>{request.message}</p>

  {#key request.id}
    {#if request.mode === 'form'}
      <form class='grid gap-3' onsubmit={submit}>
        {#each request.fields as field, index (field.name)}
          {@const id = `${titleId}-field-${index}`}
          {@const descriptionId = field.description
            ? `${id}-description`
            : undefined}
          <div class='grid min-w-0 gap-1'>
            <label for={id} class='text-sm font-medium'>
              {field.label}
              {#if field.required}<span class='text-error' aria-hidden='true'>*</span>{/if}
            </label>
            {#if field.description}<p id={descriptionId} class='text-xs break-words text-base-content/70'>{field.description}</p>{/if}
            {#if field.type === 'string'}
              <input {id} name={field.name}
                     type={field.writeOnly
                       ? 'password'
                       : field.format === 'uri'
                       ? 'url'
                       : field.format === 'date-time'
                       ? 'text'
                       : field.format ?? 'text'}
                     pattern={field.format === 'date-time'
                       ? dateTimePattern
                       : undefined}
                     aria-describedby={descriptionId}
                     value={field.writeOnly
                       ? ''
                       : field.default ?? ''}
                     minlength={field.minLength}
                     maxlength={field.maxLength}
                     required={field.required}
                     autocomplete={field.writeOnly ? 'new-password' : 'off'}
                     disabled={disabled || pending}
                     class='input input-sm w-full'>
            {:else if field.type === 'number' || field.type === 'integer'}
              {@const integer = field.type === 'integer'}
              <input {id} name={field.name} type='number'
                     aria-describedby={descriptionId}
                     value={field.default ?? ''}
                     min={integer && field.min != null
                       ? Math.ceil(field.min)
                       : field.min}
                     max={integer && field.max != null
                       ? Math.floor(field.max)
                       : field.max}
                     step={integer ? 1 : 'any'}
                     required={field.required}
                     disabled={disabled || pending}
                     class='input input-sm w-full'>
            {:else if field.type === 'boolean'}
              <select {id} name={field.name}
                      aria-describedby={descriptionId}
                      value={field.default === undefined
                        ? ''
                        : String(field.default)}
                      required={field.required}
                      disabled={disabled || pending}
                      class='select select-sm w-full'>
                <option value=''>{uiM('acp_elicitation_select')}</option>
                <option value='true'>{uiM('acp_elicitation_yes')}</option>
                <option value='false'>{uiM('acp_elicitation_no')}</option>
              </select>
            {:else if field.type === 'select'}
              {@const defaultIndex = field.choices.findIndex(choice => choice.value === field.default)}
              <select {id} name={field.name}
                      aria-describedby={descriptionId}
                      value={defaultIndex < 0
                        ? ''
                        : String(defaultIndex)}
                      required={field.required}
                      disabled={disabled || pending}
                      class='select select-sm w-full'>
                <option value=''>{uiM('acp_elicitation_select')}</option>
                {#each field.choices as choice, choiceIndex (choice.value)}
                  <option value={String(choiceIndex)}>{choice.label}</option>
                {/each}
              </select>
            {:else if field.type === 'multi-select'}
              {@const min = field.minItems ?? 0}
              {@const max = field.maxItems ?? field.choices.length}
              {@const required = field.required ?? false}
              <select {id} name={field.name} multiple
                      aria-describedby={descriptionId}
                      required={required && min > 0}
                      disabled={disabled || pending}
                      use:limitChoices={{ min, max, required }}
                      class='select h-auto min-h-20 w-full p-2'>
                {#each field.choices as choice, choiceIndex (choice.value)}
                  <option value={String(choiceIndex)} selected={Array.isArray(field.default) && field.default.includes(choice.value)}>{choice.label}</option>
                {/each}
              </select>
            {/if}
          </div>
        {/each}
        <div class='flex flex-wrap gap-2'>
          <Button size='sm' variant='primary' type='submit' {disabled} loading={pending}>{uiM('acp_elicitation_submit')}</Button>
          {@render alternativeActions()}
        </div>
      </form>
    {:else}
      {#if target}
        <p class='grid gap-1 text-xs'>
          <strong class='break-all'>{target.host}</strong>
          <span class='font-mono break-all'>{target.href}</span>
          {#if target.hostname.split('.').some(label => label.startsWith('xn--'))}
            <span class='font-medium text-warning'>{uiM('acp_elicitation_check_url')}</span>
          {/if}
        </p>
      {:else}
        <p role='status' class='text-sm text-error'>{uiM('acp_elicitation_invalid_url')}</p>
      {/if}
      <div class='flex flex-wrap gap-2'>
        {#if target && onopenurl}
          <Button size='sm' disabled={disabled || pending || opening} loading={opening} onclick={openTarget}>{uiM('acp_elicitation_open')}</Button>
          {#if failed === request.id}
            <span role='alert'>{uiM('acp_elicitation_invalid_url')}</span>
          {/if}
        {:else if target && !disabled && !pending}
          <a href={target.href}
             target='_blank'
             rel='noopener noreferrer'
             class='btn btn-primary btn-sm'
             onclick={() => onrespond({ action: 'accept' })}>
            {uiM('acp_elicitation_open')}
          </a>
        {/if}
        {@render alternativeActions()}
      </div>
    {/if}
  {/key}
</section>

{#snippet alternativeActions()}
  <Button size='sm' variant='ghost' disabled={disabled || pending || opening} onclick={() => onrespond({ action: 'decline' })}>{uiM('acp_elicitation_decline')}</Button>
  <Button size='sm' variant='ghost' disabled={disabled || pending || opening} onclick={() => onrespond({ action: 'cancel' })}>{uiM('confirm_cancel')}</Button>
{/snippet}
