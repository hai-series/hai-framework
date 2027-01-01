<script lang='ts'>
  import type { UiEntry, UiField } from '../../ui-catalog.js'
  import type { Values } from './examples.js'
  import { browser } from '$app/env'
  import { resolve } from '$app/paths'
  import { tick, untrack } from 'svelte'
  import * as m from '#lib/paraglide/messages.js'
  import { memberPath, optionLabel, parameterText } from '../../ui-catalog.js'
  import { controlValue, editable, exampleCode, exampleText, exampleValues, parameterExample } from './examples.js'
  import { loadExample } from './loaders.js'
  import { scenarios, usesHostAction } from './scenarios.js'
  import Source from './Source.svelte'

  const { item, fields }: { item: UiEntry & { entry: string, example: string, image?: string }, fields: UiField[] } = $props()
  const id = $props.id()
  const name = $derived(item.name)
  const original = untrack(() => exampleValues(item.name))
  const presets = untrack(() => scenarios(item.name, fields, original))
  let active = $state(0)
  let mode = $state<import('./scenarios.js').DemoMode>()
  let expanded = $state(false)
  let panel = $state<HTMLDivElement>()
  let canvas: HTMLDivElement
  let values = $state<Values>({ ...original })
  const text = untrack(() => exampleText(item.name, fields))
  let content = $state(text?.value ?? '')
  let tab = $state('current')
  let narrow = $state(false)
  let revision = $state(0)
  let error = $state('')
  let history = $state<string[]>([])
  const controls = $derived(editable(fields, values, name).filter(field => name !== 'DataTable'
    || !['defaultExpanded', 'showExpandAll'].includes(field.name)))
  const integrations = $derived(fields.filter(field => !fieldControl(field) && fieldPreset(field.name) < 0))
  let selected = $state('')
  const integration = $derived(integrations.find(field => field.name === selected) ?? integrations[0])
  let sourcePanel: HTMLDivElement
  async function showIntegration(field: UiField) {
    selected = field.name
    tab = 'host'
    await tick()
    sourcePanel.querySelector('select')?.focus({ preventScroll: true })
    sourcePanel.scrollIntoView({ block: 'center' })
  }
  // ARIA 同时接收布尔值和同名字符串，不能把两种值都提交为 "true"。
  function optionKey(field: UiField, value: unknown) {
    return typeof value === 'string' && field.choices?.some(choice => typeof choice === 'boolean' && String(choice) === value)
      ? JSON.stringify(value)
      : String(value)
  }
  const code = $derived(exampleCode(name, fields, values, content, mode))
  const tabs = $derived([
    {
      key: 'current',
      title: m.ui_current(),
    },
    ...(integration
      ? [
        {
          key: 'host',
          title: m.ui_host_sample(),
        },
      ]
      : []),
    ...(item.example
      ? [
        {
          key: 'source',
          title: m.ui_source(),
        },
      ]
      : []),
    { key: 'events', title: `${m.ui_events()} (${history.length})` },
  ])
  const preview = browser
    ? untrack(() => loadExample(item.entry, item.name))
    : undefined

  function reset(index = 0) {
    active = index
    tab = 'current'
    mode = presets[index - 1]?.mode
    values = structuredClone({
      ...original,
      ...presets[index - 1]?.props,
    })
    history = []
    error = ''
    content = presets[index - 1]?.content ?? text?.value ?? ''
    revision++
  }
  function update(key: string, value: unknown) {
    if (name === 'DataTable' && key === 'defaultExpanded') {
      // 初始选项需要用一张未指定展开键的新表演示。
      delete values.expandedKeys
      revision++
    }
    if ([
      'initialMode',
      'initialIdentifier',
      'initialRun',
      'initialOutlineCollapsed',
      'artifacts',
      'tours',
      'methods',
      'operations',
      'initialId',
    ].includes(key)) {
      revision++
    }
    active = -1
    if (key === 'ratio' && name === 'SplitPane')
      values.width = undefined
    if (key.startsWith('options.')) {
      values.options = { ...values.options as Values, [key.slice('options.'.length)]: value }
      return
    }
    if (key === 'multiple' && (name === 'Accordion' || name === 'Combobox')) {
      const previous = values.value
      values.value = value
        ? (previous
          ? [previous]
          : [])
        : Array.isArray(previous)
        ? previous[0] ?? ''
        : ''
    }
    values[key] = value
  }
  function fieldControl(field: UiField) {
    if (field.name === text?.key || field.name === text?.key.split('.')[0])
      return text.key
    return controls.find(control => control.name === field.name || control.name.startsWith(`${field.name}.`))?.name
  }
  // 需要完整数据源或插槽的效果由预编译的场景展示。
  function fieldPreset(key: string) {
    if (name === 'CodeWorkspace' && ['inspector', 'selectionActions'].includes(key))
      return presets.findIndex(item => item.props.target)
    if (name === 'AiDocumentEditor' && ['onpreviewinput', 'onpreviewblur'].includes(key))
      return presets.findIndex(item => item.props.editable)
    if (key === 'onhistory' || key === 'onavatarchange')
      return presets.findIndex(item => usesHostAction(name, key, item.props))
    if (name === 'DataTable' && (key === 'loadAggregates' || key === 'aggregateKey'))
      return presets.findIndex(item => item.mode === 'pages')
    if (name === 'DataTable' && [
      'loadPage',
      'page',
      'pageSize',
      'pagination',
      'defaultExpanded',
      'showExpandAll',
    ].includes(key)) {
      return presets.findIndex(item => item.mode === 'asyncDetails')
    }
    if (name === 'DataTable' && (key === 'rowDetail' || key === 'onexpandedchange'))
      return presets.findIndex(item => item.mode === 'details')
    if (key === 'isDateUnavailable')
      return presets.findIndex(item => item.mode === 'weekdays')
    if (key === 'onsave')
      return presets.findIndex(item => item.mode === 'save')
    if (key === 'getLimits')
      return presets.findIndex(item => item.mode === 'limits')
    return presets.findIndex(item => Object.hasOwn(item.props, key))
  }
  function showPreset(index: number) {
    reset(index + 1)
    canvas.focus({ preventScroll: true })
    canvas.scrollIntoView({ block: 'center' })
  }
  async function edit(key: string) {
    if (controls.findIndex(field => field.name === key) >= 7)
      expanded = true
    await tick()
    const input = panel?.querySelector<HTMLElement>(`[aria-label="${CSS.escape(key)}"]`)
    input?.focus({ preventScroll: true })
    input?.scrollIntoView({ block: 'center' })
  }
  function report(event: string) {
    history = [event, ...history].slice(0, 20)
  }
  function setJson(field: UiField, raw: string) {
    try {
      const input: unknown = JSON.parse(raw)
      if (input === null || typeof input !== 'object' || Array.isArray(input) !== Array.isArray(values[field.name]))
        throw new TypeError('Invalid data shape')
      update(field.name, input)
      error = ''
    }
    catch {
      error = field.name
    }
  }
</script>

{#snippet caption(key: string)}
  {const info = $derived(parameterText(name, key))}
  <span class='flex flex-wrap items-baseline gap-x-1.5' title={info.description}>
    <span id='{id}-{key}' class='text-sm font-medium'>{info.label}<span class='sr-only'> {info.description}</span></span>
    <code class='text-xs text-base-content/70'>{key}</code>
  </span>
{/snippet}

{#snippet editor(field: UiField)}
  {const key = $derived(field.name)}
  {const value = $derived(controlValue(values, field))}
  <label class='control'>
    {@render caption(key)}
    {#if field.choices}
      <select class='select select-sm' aria-label={key} aria-describedby='{id}-{key}' value={optionKey(field, value)}
              onchange={event => update(key, field.choices?.find(choice => optionKey(field, choice) === event.currentTarget.value))}>
        {#if !field.required && (field.initial === undefined || field.initial === 'undefined') && !field.choices.includes('')}<option value=''>{m.ui_default_option()}</option>{/if}
        {#each field.choices as choice (choice)}
          {const token = $derived(optionKey(field, choice))}
          <option value={token}>{optionLabel(key, choice)}{token !== String(choice)
            ? ` (${token})`
            : ''}</option>
        {/each}
      </select>
    {:else if field.type === 'DateValue'}
      <input class='input input-sm' type='date' aria-label={key} aria-describedby='{id}-{key}' value={String(value)}
             min={key !== 'minValue'
               ? String(values.minValue ?? '')
               : undefined}
             max={key !== 'maxValue'
               ? String(values.maxValue ?? '')
               : undefined}
             onchange={(event) => {
               if (event.currentTarget.reportValidity())
                 update(key, event.currentTarget.value || undefined)
             }} />
    {:else if field.kind === 'boolean'}
      <input type='checkbox' class='toggle toggle-primary toggle-sm' aria-label={key} aria-describedby='{id}-{key}' checked={Boolean(value)} onchange={event => update(key, event.currentTarget.checked)} />
    {:else if typeof value === 'string' && [
      'content',
      'output',
      'patch',
      'oldText',
      'newText',
    ].includes(key)}
      <textarea class='textarea h-28 w-full font-mono text-sm' aria-label={key} aria-describedby='{id}-{key}' value={value}
                oninput={event => update(key, event.currentTarget.value)}></textarea>
    {:else if typeof value === 'object'}
      <textarea class='textarea mt-1 h-32 w-full font-mono text-xs' aria-label={key} aria-describedby='{id}-{key}' value={JSON.stringify(value, null, 2)}
                onchange={event => setJson(field, event.currentTarget.value)}></textarea>
      {#if error === key}<small class='text-error' role='alert'>{m.ui_invalid()}</small>{/if}
    {:else if field.kind === 'number' || typeof value === 'number'}
      {const invalidStep = $derived(name === 'Range' && key === 'step' && typeof value === 'number' && (!Number.isFinite(value) || value <= 0))}
      <input class='input input-sm' aria-label={key} aria-describedby='{id}-{key}' aria-invalid={invalidStep || undefined}
             type='number' value={value} oninput={event => update(key, event.currentTarget.value === ''
               ? undefined
               : event.currentTarget.valueAsNumber)} />
      {#if invalidStep}<small class='text-error' role='alert'>{m.ui_invalid()}</small>{/if}
    {:else}
      <input class='input input-sm' aria-label={key} aria-describedby='{id}-{key}' value={String(value)} oninput={event => update(key, event.currentTarget.value)} />
    {/if}
  </label>
{/snippet}

<div class='space-y-3 sm:space-y-5'>
  <div>
    <div class='hidden sm:block mb-2 text-sm text-primary'>{item.group}</div>
    <h1 class='ui-title'>{name}</h1>
    <p class='mt-1 text-sm leading-5 sm:mt-3 sm:text-base sm:leading-7 text-base-content/80'>{item.description}</p>
  </div>
  <div class='overflow-clip rounded-box border border-base-300 bg-base-100 shadow-xs'>
    <div class='flex flex-wrap items-center justify-between gap-2 border-b border-base-300 px-4 py-3 sm:px-5'>
      <h2 class='font-semibold'>{m.ui_preview()}</h2>
      <div class='flex flex-wrap items-center gap-2'>
        <button class='btn btn-sm btn-ghost' type='button' aria-pressed={narrow} onclick={() => narrow = !narrow}>
          <span class='icon-[tabler--device-mobile] size-4'></span>{narrow
            ? m.ui_wide()
            : m.ui_phone()}
        </button>
        <button class='btn btn-sm btn-ghost' type='button' onclick={() => reset()}>
          <span class='icon-[tabler--restore] size-4'></span>{m.ui_reset()}
        </button>
        <a href='#api' class='btn btn-sm btn-outline'>{m.ui_api()}</a>
      </div>
    </div>
    {#if presets.length}
      <label class='flex items-center gap-3 border-b border-base-300 px-4 py-2 sm:hidden'>
        <span class='text-sm font-medium'>{m.ui_scenarios()}</span>
        <select class='select select-sm min-w-0 flex-1' value={active} onchange={event => reset(Number(event.currentTarget.value))}>
          <option value={0}>{m.ui_baseline()}</option>
          {#each presets as preset, i (preset.label)}
            <option value={i + 1}>{preset.label}</option>
          {/each}
        </select>
      </label>
      <div class='presets' role='group' aria-label={m.ui_scenarios()}>
        <span class='text-xs font-medium opacity-65'>{m.ui_scenarios()}</span>
        <button type='button' aria-pressed={active === 0} onclick={() => reset()}>{m.ui_baseline()}</button>
        {#each presets as preset, i (preset.label)}
          <button type='button' aria-pressed={active === i + 1} onclick={() => reset(i + 1)}>{preset.label}</button>
        {/each}
      </div>
    {/if}
    <div class='canvas' bind:this={canvas} tabindex='-1'>
      {#if name === 'DataTable' && (mode === 'details' || mode === 'asyncDetails')}
        <div class='flex flex-wrap items-center gap-x-8 gap-y-2 border-b border-base-300 bg-base-100 px-4 py-3'>
          {#each ['defaultExpanded', 'showExpandAll'] as key (key)}
            {const info = $derived(parameterText(name, key))}
            <label class='inline-flex cursor-pointer items-center gap-2 text-sm font-medium' title={info.description}>
              <input type='checkbox' class='toggle toggle-primary toggle-sm' aria-label={key} checked={Boolean(values[key])}
                     onchange={event => update(key, event.currentTarget.checked)} />
              {info.label}
              <code class='text-xs font-normal text-base-content/60'>{key}</code>
            </label>
          {/each}
        </div>
      {/if}
      <div class={[
        'mx-auto grid min-h-56 w-full min-w-0 place-items-center',
        { 'max-w-sm': narrow },
      ]}>
        {#key revision}
          <svelte:boundary>
            {#if preview}
              {#await preview then module}
                <module.Preview Demo={module.Demo} ui={module.ui} {name} {fields} {values} {content} {mode} {report} {update} />
              {:catch}
                <p class='text-sm' role='alert'>{m.ui_example_error()}</p>
              {/await}
            {/if}
            {#snippet failed()}
              <p class='text-sm' role='alert'>{m.ui_example_error()}</p>
            {/snippet}
          </svelte:boundary>
        {/key}
      </div>
    </div>
    {#if name === 'AiDocumentEditor'}
      <p class='px-5 pb-3 text-sm text-base-content/70'>{m.ui_document_hint()}</p>
    {:else if name === 'CrudPage'}
      <p class='px-5 pb-3 text-sm text-base-content/70'>{m.ui_crud_tip()}</p>
    {:else if name === 'DataTable'}
      <p class='px-5 pb-3 text-sm text-base-content/70'>{m.ui_table_tip()}</p>
    {:else if name === 'UserProfile' && values.avatarUploadUrl}
      <p class='px-5 pb-3 text-sm text-base-content/70'>{m.ui_avatar_local()}</p>
    {:else if name === 'ArtifactWorkspace'}
      <p class='px-5 pb-3 text-sm text-base-content/70'>{m.ui_local_save_hint()}</p>
    {:else if name === 'CodeWorkspace'}
      <p class='px-5 pb-3 text-sm text-base-content/70'>{m.ui_code_hint()}</p>
    {/if}
    {#if /Auth|Login|Register|Password|Recovery|Feedback|Upload|EncryptedInput/.test(name)}
      <p class='px-5 pb-3 text-sm text-base-content/60'>
        {m.ui_local()}
        {#if name === 'AuthPanel'}{m.ui_directory_hint()}{/if}
      </p>
    {/if}
    {#if controls.length || text}
      <div bind:this={panel} class='border-t border-base-300 p-4 sm:p-5'>
        <h2 class='mb-4 font-semibold'>{name === 'CodeWorkspace'
          ? m.ui_display_options()
          : m.ui_props()}</h2>
        <div class='controls'>
          {#if text}
            <label class='control'>{@render caption(text.key)}<input class='input input-sm' aria-label={text.key} aria-describedby='{id}-{text.key}' bind:value={content} /></label>
          {/if}
          {#each controls.slice(0, 7) as field (field.name)}{@render editor(field)}{/each}
        </div>
        {#if controls.length > 7}
          <details class='mt-4' bind:open={expanded}>
            <summary class='cursor-pointer text-sm font-medium text-primary'>{m.ui_more()} ({controls.length - 7})</summary>
            <div class='controls mt-4'>
              {#each controls.slice(7) as field (field.name)}{@render editor(field)}{/each}
            </div>
          </details>
        {/if}
      </div>
    {/if}
  </div>
  <div class='flex flex-wrap gap-2' bind:this={sourcePanel}>
    {#each tabs as option (option.key)}
      <button type='button' class={[
        'btn btn-sm btn-ghost',
        { 'btn-active': tab === option.key },
      ]} aria-pressed={tab === option.key}
              onclick={() => tab = option.key}>{option.title}</button>
    {/each}
    {#if tab === 'host' && integration}
      <div class='mt-2 basis-full min-w-0 space-y-2'>
        <select class='select select-sm w-full sm:max-w-sm' aria-label={m.ui_host_sample()} value={integration.name} onchange={event => selected = event.currentTarget.value}>
          {#each integrations as field (field.name)}
            <option value={field.name}>{parameterText(name, field.name).label} · {field.name}</option>
          {/each}
        </select>
        <p class='text-sm'>{parameterText(name, integration.name).description}</p>
        <p class='text-xs text-base-content/70'>{m.ui_host_hint()}</p>
      </div>
    {/if}
  </div>
  {#if tab === 'events'}
    <div class='space-y-2 rounded-xl border border-base-300 p-5'>
      <button class='btn btn-sm float-end' type='button' onclick={() => history = []}>{m.ui_clear()}</button>
      {#each history as event, i (i)}
        <div class='font-mono text-sm'>{history.length - i} · {event}</div>
      {:else}
        <p>{m.ui_no_events()}</p>
      {/each}
    </div>
  {:else}
    <Source code={tab === 'host' && integration
      ? parameterExample(name, integration, parameterText(name, integration.name).label)
      : tab === 'source'
      ? item.example
      : code} />
    {#if tab === 'source' && item.image}
      <details class='mt-4'>
        <summary class='cursor-pointer'>{m.ui_snapshot()}</summary>
        <img src={`${resolve('/')}guide-images/${item.image}`} alt={item.name} class='mt-2 max-w-full' loading='lazy' />
      </details>
    {/if}
  {/if}
  <section id='api' class='scroll-mt-32 pt-3'>
    <h2 class='mb-4 text-xl font-semibold'>{m.ui_api()}</h2>
    <div class='overflow-auto rounded-xl border border-base-300'>
      <table class='table table-sm'>
        <thead class='bg-base-200'><tr><th>{m.ui_props()}</th><th>{m.ui_type()}</th><th>{m.ui_default()}</th></tr></thead>
        <tbody>
          {#each fields as field (field.name)}
            {const info = $derived(parameterText(name, field.name))}
            {const key = $derived(fieldControl(field))}
            {const scene = $derived(fieldPreset(field.name))}
            <tr>
              <td>
                <div class='font-medium'>{info.label}</div>
                {#if key}
                  <button type='button' class='inline-flex cursor-pointer items-center gap-1 text-primary hover:underline'
                          aria-label={m.ui_edit_prop({ name: field.name })} onclick={() => edit(key)}>
                    <code>{field.binding ? 'bind:' : ''}{field.name}</code>
                    <span class='icon-[tabler--adjustments-horizontal] size-3.5 shrink-0'></span>
                  </button>
                {:else if scene >= 0}
                  <button type='button' class='inline-flex cursor-pointer items-center gap-1 text-primary hover:underline'
                          aria-label={m.ui_try_prop({ name: field.name })} onclick={() => showPreset(scene)}>
                    <code>{field.name}</code>
                    <span class='icon-[tabler--player-play] size-3.5 shrink-0'></span>
                  </button>
                  <div class='text-xs opacity-65'>{presets[scene].label}</div>
                {:else}
                  <button type='button' class='inline-flex cursor-pointer items-center gap-1 text-primary hover:underline'
                          aria-label={m.ui_host_link({ name: field.name })} onclick={() => showIntegration(field)}>
                    <code>{field.binding ? 'bind:' : ''}{field.name}</code>
                    <span class='icon-[tabler--code] size-3.5 shrink-0'></span>
                  </button>
                  <div class='text-xs opacity-65'>{m.ui_host_sample()}</div>
                {/if}
                {#if field.required}<div class='text-xs text-primary'>{m.ui_required()}</div>{/if}
                <p class='mt-1 text-sm text-base-content/75'>{info.description}</p>
              </td>
              <td>
                <code>{field.type}</code>
                {#if field.choices}
                  <div class='mt-1 text-xs text-base-content/75'>
                    {field.choices.map((choice) => {
                      const label = optionLabel(field.name, choice)
                      const key = optionKey(field, choice)
                      return label === key
                        ? key
                        : `${label} (${key || '""'})`
                    }).join(' · ')}
                  </div>
                {/if}
                {#if field.fields?.length}
                  <details><summary class='cursor-pointer text-primary'>{m.ui_props()} ({field.fields.length})</summary>
                    {#each field.fields as member (member)}
                      {const child = $derived(parameterText(name, memberPath(field.name, member)))}
                      <div class='mt-2'>
                        <span class='me-1 font-medium'>{child.label}</span>
                        <code>{member}</code>
                        <p class='text-sm text-base-content/75'>{child.description}</p>
                      </div>
                    {/each}
                  </details>
                {/if}
              </td>
              <td><code>{field.initial ?? '—'}</code></td>
            </tr>
          {:else}
            <tr><td colspan='3'>—</td></tr>
          {/each}
        </tbody>
      </table>
    </div>
  </section>
</div>

<style>
  .presets {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: .375rem;
    padding: .75rem 1.25rem;
    border-bottom: 1px solid var(--color-base-300);
  }
  .presets span { margin-inline-end: .5rem; }
  .presets button {
    max-width: 100%;
    min-height: 2rem;
    padding: .375rem .75rem;
    border: 1px solid transparent;
    border-radius: var(--radius-field);
    color: color-mix(in oklab, var(--color-base-content) 78%, transparent);
    font-size: .8125rem;
    font-weight: 500;
    line-height: 1.45;
    overflow-wrap: anywhere;
    cursor: pointer;
  }
  .presets button:hover { background: var(--color-base-200); }
  .presets button[aria-pressed='true'] {
    color: var(--color-primary);
    background: color-mix(in oklab, var(--color-primary) 9%, var(--color-base-100));
    border-color: color-mix(in oklab, var(--color-primary) 22%, transparent);
    font-weight: 600;
  }
  .presets button:focus-visible { outline: 2px solid var(--hai-focus-color); outline-offset: 2px; }
  .canvas {
    padding: clamp(.75rem, 3vw, 2rem);
    background-color: color-mix(in oklab, var(--color-base-200) 36%, var(--color-base-100));
    background-image: radial-gradient(color-mix(in oklab, var(--color-base-content) 10%, transparent) .8px, transparent .8px);
    background-size: 18px 18px;
    max-height: 42rem;
    overflow: auto;
  }
  .canvas:has(:global([data-preview='DataTable'] .detail-panel)) {
    max-height: none;
  }
  /* 打开面板时固定输入框的起点，避免光标下的控件跳动。 */
  .canvas > div:has(:global([data-preview='CronExpressionBuilder']), :global([data-preview='ScheduleInput'])) {
    min-height: 0;
    padding-block: .75rem;
  }
  .controls { display: grid; gap: 1rem 1.25rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr)); }
  .control { display: grid; gap: .4rem; min-width: 0; overflow-wrap: anywhere; }
  /* 长译名换行时，同一行的控件仍共用输入框起点。 */
  .control:not(:has(textarea)) { grid-row: span 2; grid-template-rows: subgrid; align-items: start; }
  .control :is(.input,.select) { width: 100%; }
  .control .toggle { margin-top: .3rem; justify-self: start; }
  .control:has(textarea) { grid-column: 1 / -1; }
  @media (pointer: coarse) {
    .presets button { min-height: var(--hai-touch-target-min); }
  }
  @media (max-width: 639px) {
    .presets { display: none; }
    .canvas { padding: .75rem; }
  }
  @media (max-width: 520px) {
    .controls { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .control:has(.input:not([type='number'])) { grid-column: 1 / -1; }
  }
  td { vertical-align: top; padding: .85rem; overflow-wrap: anywhere; min-width: 8rem; }
  td:nth-child(2) { min-width: 12rem; }
  td code { font-size: .8rem; }
</style>
