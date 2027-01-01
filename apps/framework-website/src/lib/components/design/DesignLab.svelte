<script lang='ts'>
  import type { Component } from 'svelte'
  import type { DesignExample } from '#lib/docs-types.js'
  import { browser } from '$app/env'
  import { on } from 'svelte/events'
  import * as m from '#lib/paraglide/messages.js'
  import CopyCode from '../CopyCode.svelte'
  import Source from '../ui/Source.svelte'

  const { lab }: { lab: { anchor: string, examples: DesignExample[] } } = $props()
  const demos = import.meta.glob<{ default: Component<{ count?: number }> }>([
    './examples/*.svelte',
    './counterexamples/*.svelte',
    '../ui/layouts/{Settings,Inbox,Mobile}.svelte',
  ])
  const views = [
    m.design_play(),
    m.design_compare(),
    m.design_source(),
  ]
  let index = $state(0)
  let view = $state(0)
  let revision = $state(0)
  let compared = $state(false)
  let showCounterCode = $state(false)
  let narrow = $state(false)
  const item = $derived(lab.examples[index])
  const single = $derived(lab.examples.length === 1)
  // 导航和布局在对比时也保留可用宽度，以免意外触发手机断点。
  const wide = $derived(single || item.count !== undefined || lab.anchor === 'work' || lab.anchor === 'entry' || item.name === 'Quick' || item.name === 'Sort')
  const loaded = $derived(browser
    ? demos[item.path]()
    : undefined)

  const counter = $derived(browser && compared
    ? demos[`./counterexamples/${item.name}.svelte`]()
    : undefined)

  // 复制固定的正例，排除当前试填数据和反例源码。
  const reference = $derived([
    `# ${item.title}`,
    m.design_ai_goal(),
    m.design_ai_check(),
    `## ${m.design_how()}`,
    item.fix,
    `## ${m.design_verify()}`,
    item.action,
    item.result,
    `## ${m.design_good_source()}`,
    m.design_use(),
    ['```svelte', item.code, '```'].join('\n'),
  ].join('\n\n'))

  function select(next: number) {
    index = next
    compared = view === 1
  }

  function switchView(next: number) {
    if (next === 1)
      compared = true
    if (next === 2)
      showCounterCode = false
    view = next
  }

  // 菜单仍通过 onselect 更新演示内部状态，示例锚点不覆盖读者的章节链接。
  function keepChapter(node: HTMLElement) {
    return on(node, 'click', (event) => {
      if (event.target instanceof Element && event.target.closest('a[href^="#"]'))
        event.preventDefault()
    })
  }
</script>

{#snippet example(isCounter: boolean)}
  {const component = $derived(isCounter ? counter : loaded)}
  <div class={[
    'live',
    { narrow },
  ]} role='group' aria-label={isCounter
    ? m.design_avoid()
    : m.design_good()}
       data-design-live={isCounter ? undefined : ''} data-design-counter={isCounter ? '' : undefined} {@attach keepChapter}>
    {#key revision}
      {#if component}
        {#await component}
          <div class='skeleton h-40'></div>
        {:then demo}
          <demo.default {...(!isCounter && item.count
            ? { count: item.count }
            : {})} />
        {:catch}
          <p role='alert'>{m.ui_example_error()}</p>
        {/await}
      {:else}
        <div class='skeleton h-40'></div>
      {/if}
    {/key}
  </div>
{/snippet}

<div class='lab' data-design-lab={lab.anchor}>
  {#if !single}
    <div class='choices' role='group' aria-label={m.design_choose()}>
      {#each lab.examples as example, i (example.name)}
        <button type='button' aria-pressed={index === i} onclick={() => select(i)}>{example.title}</button>
      {/each}
    </div>
    <select aria-label={m.design_choose()} class='select w-full' value={index} onchange={e => select(Number(e.currentTarget.value))}>
      {#each lab.examples as example, i (example.name)}
        <option value={i}>{i + 1} / {lab.examples.length} · {example.title}</option>
      {/each}
    </select>
  {/if}
  <div class='stage' data-design-example={item.name}>
    <div class='controls'>
      <div class='switch' role='group' aria-label={m.design_mode()}>
        {#each views as title, i (title)}
          <button type='button' aria-pressed={view === i} onclick={() => switchView(i)}>{title}</button>
        {/each}
      </div>
      <div class='actions'>
        {#key item.name}<span class='text-primary'><CopyCode code={reference} label={m.design_copy_ai()} /></span>{/key}
        {#if view !== 2}
          <button class='size-switch' type='button' aria-pressed={narrow} onclick={() => narrow = !narrow}>
            <span class={narrow ? 'icon-[tabler--device-desktop]' : 'icon-[tabler--device-mobile]'} aria-hidden='true'></span>
            {narrow
              ? m.ui_wide()
              : m.ui_phone()}
          </button>
        {/if}
        <button type='button' onclick={() => {
          narrow = false
          revision++
          if (view === 2)
            view = 0
        }}><span class='icon-[tabler--refresh]' aria-hidden='true'></span>{m.ui_reset()}</button>
      </div>
    </div>
    <div hidden={view === 2}>
      <div class='hint' aria-live='polite'>
        <span class='icon-[tabler--hand-click] mt-0.5 size-5 shrink-0 text-primary' aria-hidden='true'></span>
        <div>{item.action}
          {#if single && view === 0}<p class='mt-2'><b>{m.design_verify()}</b> · {item.result}</p>{/if}
          {#if view === 1}<p class='mt-1 text-xs'>{m.design_both()}</p>{/if}
        </div>
      </div>
      <div class={[
        'surface',
        { compare: view === 1 && !wide },
      ]}>
        {#if compared}
          <div class='case negative' hidden={view !== 1}>
            <div class='caption'><span aria-hidden='true' class='icon-[tabler--circle-x]'></span>{m.design_avoid()}<small>{m.design_simulate_notice()}</small></div>
            {@render example(true)}
          </div>
        {/if}
        <div class='case positive'>
          {#if view === 1}<div class='caption'><span aria-hidden='true' class='icon-[tabler--circle-check]'></span>{m.design_good()}</div>{/if}
          {@render example(false)}
        </div>
      </div>
    </div>
    {#if view !== 0}
      <dl class='review'>
        <div><dt>{m.design_why()}</dt><dd>{item.problem}</dd></div>
        <div><dt>{m.design_how()}</dt><dd>{item.fix}</dd></div>
        <div><dt>{m.design_verify()}</dt><dd>{item.result}</dd></div>
      </dl>
    {/if}
    {#if view === 2}
      <div class='source'>
        <div class='code-options' role='group' aria-label={m.design_source_side()}>
          <button type='button' data-code-side='positive' aria-pressed={!showCounterCode} onclick={() => showCounterCode = false}>{m.design_good_source()}</button>
          <button type='button' data-code-side='negative' aria-pressed={showCounterCode} onclick={() => showCounterCode = true}>{m.design_counter_source()}</button>
        </div>
        <p class={{ warning: showCounterCode }}>{showCounterCode
          ? m.design_warning()
          : m.design_use()}</p>
        {#key item.name + showCounterCode}<Source code={showCounterCode ? item.counterCode : item.code} />{/key}
      </div>
    {/if}
  </div>
</div>

<style>
  .lab { container: lab / inline-size; margin-top: 1rem; font-size: .9rem; line-height: 1.55; }
  .stage { border: 1px solid var(--doc-divider); background: var(--color-base-100); border-radius: .85rem; }
  .controls, .choices, .actions, .switch, .caption, .hint { display: flex; align-items: center; flex-wrap: wrap; gap: .375rem; }
  .choices { gap: .25rem .45rem; margin-bottom: .85rem; }
  .lab button {
    min-height: 2.5rem; display: inline-flex; align-items: center; justify-content: center; gap: .35rem;
    border-radius: .5rem; cursor: pointer; padding: .45rem .8rem; font-weight: 540; color: var(--doc-muted);
  }
  .lab button:focus-visible { outline: 2px solid var(--hai-focus-color, var(--color-primary)); outline-offset: 1px; }
  .lab button:hover { background: var(--color-base-200); color: var(--color-base-content); }
  .choices button { border: 1px solid var(--doc-divider); }
  .choices button[aria-pressed=true] { background: var(--color-primary); color: var(--color-primary-content); border-color: transparent; }
  .lab select { display: none; margin-bottom: .75rem; }
  .controls { justify-content: space-between; border-bottom: 1px solid var(--doc-divider); padding: .5rem .7rem; font-size: .84rem; }
  .switch { gap: .15rem; padding: .18rem; border-radius: .6rem; background: var(--color-base-200); }
  .switch button { min-height: 2.15rem; }
  .switch button[aria-pressed=true] { background: var(--color-base-100); color: var(--doc-link); box-shadow: 0 1px 4px #10255522; font-weight: 650; }
  .actions { gap: 0; margin-inline-start:auto; }
  .actions span { font-size: 1.05rem; }
  .surface, .source { padding: clamp(.55rem, 2.6cqi, 1.3rem); }
  .surface { display: grid; gap: 1rem; background: color-mix(in oklab,var(--color-base-200) 55%,transparent); border-radius: 0 0 .85rem .85rem; }
  .case { min-width: 0; }
  .hint { align-items: start; flex-wrap: nowrap; padding: .85rem 1.15rem; border-bottom: 1px solid var(--doc-divider); }
  .caption { font-size: .88rem; font-weight: 680; margin-bottom: .55rem; }
  .caption span { font-size: 1.2rem; color: var(--color-success); }
  .negative .caption span { color: var(--color-error); }
  .source > p, .hint { color: var(--doc-muted); font-size: .875rem; }
  .caption small { color: var(--doc-muted); font-weight: 450; font-size: .78rem; }
  .review { display: grid; gap: .6rem; padding: 1.1rem 1.2rem; border-top: 1px solid var(--doc-divider); }
  .review div { display: grid; gap: .4rem 1rem; grid-template-columns: minmax(7rem, 19%) 1fr; align-items: baseline; }
  .review dt { font-weight: 650; }
  .review dd { overflow-wrap: anywhere; color: var(--doc-muted); min-width: 0; }
  .review div:nth-child(2) dt { color: var(--doc-link); }
  .code-options { display: flex; flex-wrap: wrap; gap: .5rem; margin-bottom: .65rem; }
  .code-options button { border: 1px solid var(--doc-divider); }
  .code-options button[aria-pressed=true] { color: var(--doc-link); border-color: currentColor; background: color-mix(in oklab, currentColor 6%, transparent); }
  .code-options button:last-child[aria-pressed=true], .source .warning { color: color-mix(in oklab, var(--color-error) 62%, var(--color-base-content)); }
  .source { border-top: 1px solid var(--doc-divider); }
  .source > p { margin-bottom: .85rem; }
  .live { background: var(--color-base-100); margin: auto; border-radius: .65rem; border: 1px solid var(--doc-divider); min-width: 0; }
  .live.narrow { max-width: 390px; }
  @container lab (min-width: 42rem) {
    .compare { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }
  @container lab (max-width: 36rem) {
    .review { padding: .85rem; gap: .8rem; }
    .review div { grid-template-columns: minmax(0, 1fr); gap: .18rem; }
    .lab .choices, .actions .size-switch { display: none; }
    .lab select { display: block; height: 2.75rem; padding-block: .5rem; line-height: 1.5; }
    .lab button { padding: .45rem .55rem; min-height: 2.75rem; }
    .controls { padding: .35rem; gap: .1rem; }
    .hint { padding: .7rem .8rem; }
    .switch { flex: 1 0 100%; flex-wrap: nowrap; }
    .switch button { flex: auto; line-height: 1.3; padding-inline: .32rem; }
  }
</style>
