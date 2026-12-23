<script lang='ts'>
  import type { UiEntry, UiField } from '../../ui-catalog.js'
  import type { Values } from './examples.js'
  import { browser } from '$app/env'
  import { resolve } from '$app/paths'
  import { untrack } from 'svelte'
  import * as m from '#lib/paraglide/messages.js'
  import { displayDefault, editable, exampleCode, exampleText, exampleValues } from './examples.js'
  import { loadExample } from './loaders.js'
  import Source from './Source.svelte'

  const { item, fields }: { item: UiEntry & { entry: string, example: string, image?: string }, fields: UiField[] } = $props()
  const name = $derived(item.name)
  const original = untrack(() => exampleValues(item.name))
  let values = $state<Values>({ ...original })
  const text = untrack(() => exampleText(item.name, fields))
  let content = $state(text?.value ?? '')
  let tab = $state('current')
  let narrow = $state(false)
  let revision = $state(0)
  let error = $state('')
  let history = $state<string[]>([])
  const controls = $derived(editable(fields, original))
  const code = $derived(exampleCode(name, fields, values, content))
  const tabs = $derived([
    {
      key: 'current',
      title: m.ui_current(),
    },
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

  function reset() {
    values = { ...original }
    history = []
    error = ''
    content = text?.value ?? ''
    revision++
  }
  function update(key: string, value: unknown) {
    if (key === 'initialMode' || key === 'initialIdentifier')
      revision++
    values[key] = value
  }
  function report(event: string) {
    history = [event, ...history].slice(0, 20)
  }
  function setJson(field: UiField, raw: string) {
    try {
      const input: unknown = JSON.parse(raw)
      if (input === null || typeof input !== 'object' || Array.isArray(input) !== Array.isArray(original[field.name]))
        throw new TypeError('Invalid data shape')
      update(field.name, input)
      error = ''
    }
    catch {
      error = field.name
    }
  }
</script>

{#snippet editor(field: UiField)}
  {@const key = field.name}
  {@const value = values[key] ?? displayDefault(field)}
  <label class='control'>
    <span class='font-mono text-xs'>{key}</span>
    {#if field.choices}
      <select class='select select-sm' aria-label={key} value={String(value)}
              onchange={event => update(key, field.choices?.find(choice => String(choice) === event.currentTarget.value))}>
        {#if value === ''}<option value=''>—</option>{/if}
        {#each field.choices as choice (choice)}
          <option value={String(choice)}>{choice}</option>
        {/each}
      </select>
    {:else if field.kind === 'boolean'}
      <input type='checkbox' class='toggle toggle-primary toggle-sm' aria-label={key} checked={Boolean(value)} onchange={event => update(key, event.currentTarget.checked)} />
    {:else if typeof value === 'object'}
      <textarea class='textarea mt-1 h-32 w-full font-mono text-xs' aria-label={key} value={JSON.stringify(value, null, 2)}
                onchange={event => setJson(field, event.currentTarget.value)}></textarea>
      {#if error === key}<small class='text-error' role='alert'>{m.ui_invalid()}</small>{/if}
    {:else if field.kind === 'number' || typeof value === 'number'}
      <input class='input input-sm' aria-label={key} type='number' value={value} oninput={event => update(key, event.currentTarget.value === ''
        ? undefined
        : event.currentTarget.valueAsNumber)} />
    {:else}
      <input class='input input-sm' aria-label={key} value={String(value)} oninput={event => update(key, event.currentTarget.value)} />
    {/if}
  </label>
{/snippet}

<div class='space-y-5'>
  <div>
    <div class='mb-2 text-sm text-primary'>{item.group}</div>
    <h1 class='ui-title'>{name}</h1>
    <p class='mt-3 leading-7 text-base-content/75'>{item.description}</p>
  </div>
  <div class='overflow-clip rounded-xl border border-base-300'>
    <div class='flex flex-wrap items-center justify-between gap-2 border-b border-base-300 px-4 py-3'>
      <h2 class='font-semibold'>{m.ui_preview()}</h2>
      <div class='flex flex-wrap items-center gap-2'>
        <button class='btn btn-sm btn-ghost' type='button' aria-pressed={narrow} onclick={() => narrow = !narrow}>
          <span class='icon-[tabler--device-mobile] size-4'></span>{narrow
            ? m.ui_wide()
            : m.ui_phone()}
        </button>
        <button class='btn btn-sm btn-ghost' type='button' onclick={reset}>
          <span class='icon-[tabler--restore] size-4'></span>{m.ui_reset()}
        </button>
        <a href='#api' class='btn btn-sm btn-outline'>{m.ui_api()}</a>
      </div>
    </div>
    <div class='canvas'>
      <div class='mx-auto grid min-h-56 w-full min-w-0 place-items-center' class:max-w-sm={narrow}>
        {#key revision}
          <svelte:boundary>
            {#if preview}
              {#await preview then module}
                <module.Preview Demo={module.Demo} ui={module.ui} {name} {fields} {values} {content} {report} {update} />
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
    {#if /Auth|Login|Register|Password|Recovery|Feedback|Upload/.test(name)}
      <p class='px-5 pb-3 text-sm text-base-content/60'>
        {m.ui_local()}
        {#if name === 'AuthPanel'}{m.ui_directory_hint()}{/if}
      </p>
    {/if}
    {#if controls.length || text}
      <div class='border-t border-base-300 p-4'>
        <h2 class='mb-3 font-semibold'>{m.ui_props()}</h2>
        <div class='controls'>
          {#if text}
            <label class='control'><span class='font-mono text-xs'>{text.key}</span><input class='input input-sm' bind:value={content} /></label>
          {/if}
          {#each controls.slice(0, 7) as field (field.name)}{@render editor(field)}{/each}
        </div>
        {#if controls.length > 7}
          <details class='mt-4'>
            <summary class='cursor-pointer text-sm font-medium text-primary'>{m.ui_more()} ({controls.length - 7})</summary>
            <div class='controls mt-4'>
              {#each controls.slice(7) as field (field.name)}{@render editor(field)}{/each}
            </div>
          </details>
        {/if}
      </div>
    {/if}
  </div>
  <div class='flex flex-wrap gap-2'>
    {#each tabs as option (option.key)}
      <button type='button' class='btn btn-sm btn-ghost' class:btn-active={tab === option.key} aria-pressed={tab === option.key}
              onclick={() => tab = option.key}>{option.title}</button>
    {/each}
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
    <Source code={tab === 'source'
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
            <tr>
              <td><code>{field.binding ? 'bind:' : ''}{field.name}</code>
                {#if field.required}<div class='text-xs text-primary'>{m.ui_required()}</div>{/if}
              </td>
              <td>
                <code>{field.type}</code>
                {#if field.choices}<div class='mt-1 text-xs opacity-65'>{field.choices.join(' · ')}</div>{/if}
                {#if field.fields?.length}
                  <details><summary class='cursor-pointer text-primary'>{m.ui_props()} ({field.fields.length})</summary>
                    {#each field.fields as member (member)}<div class='mt-1 font-mono text-xs'>{member}</div>{/each}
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
  .canvas {
    padding: clamp(.65rem, 3vw, 2rem);
    background: radial-gradient(color-mix(in oklab, var(--color-base-content) 12%, transparent) .8px, transparent .8px) 0 0 / 15px 15px;
    max-height: 42rem; overflow: auto;
  }
  .controls { display: grid; gap: .9rem; grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr)); }
  .control { display: flex; flex-direction: column; gap: .4rem; min-width: 0; overflow-wrap: anywhere; }
  .control :is(.input,.select) { width: 100%; }
  .control .toggle { margin-top: .3rem; }
  .control:has(textarea) { grid-column: 1 / -1; }
  @media (max-width: 520px) {
    .controls { grid-template-columns: repeat(2, minmax(0, 1fr)); }
    .control:has(.input:not([type='number'])) { grid-column: 1 / -1; }
  }
  td { vertical-align: top; padding: .85rem; overflow-wrap: anywhere; min-width: 8rem; }
  td:nth-child(2) { min-width: 12rem; }
  td code { font-size: .8rem; }
</style>
