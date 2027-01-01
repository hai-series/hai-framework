<script lang='ts'>
  import type { DocumentFenceValue } from './document-edit.js'
  import { onDestroy, onMount, tick, untrack } from 'svelte'
  import { writeTextToClipboard } from '../../../internal/browser-safety.js'
  import { uiM } from '../../../messages.js'
  import { notifyWarning } from '../../../toast.svelte.js'
  import { highlightCode, isLanguageSupported } from './highlight.js'
  import { isMermaidLanguage, renderMermaidDiagram } from './mermaid-render.js'

  const { value, inserted, remoteImages, enableHighlight, showCopyButton }: {
    value: DocumentFenceValue
    inserted: boolean
    remoteImages: boolean
    enableHighlight: boolean
    showCopyButton: boolean
  } = $props()

  let language = $state(untrack(() => value.language))
  let code = $state(untrack(() => value.code))
  let editing = $state(untrack(() => inserted))
  let input = $state<HTMLTextAreaElement>()
  let editButton: HTMLButtonElement
  let diagram = $state('')
  let failed = $state(false)
  let pending = $state(false)
  let copied = $state(false)
  let feedback: ReturnType<typeof setTimeout> | undefined
  const mermaid = $derived(isMermaidLanguage(language))
  const editLabel = $derived(editing
    ? uiM('markdown_fence_done')
    : uiM('markdown_fence_edit'))
  const highlighted = $derived(!mermaid && enableHighlight && isLanguageSupported(language)
    ? highlightCode(code, language)
    : '')
  const languages = [
    'typescript',
    'javascript',
    'python',
    'bash',
    'sql',
    'json',
    'html',
    'css',
    'markdown',
    'yaml',
    'java',
    'go',
    'rust',
    'svelte',
    'mermaid',
  ]

  async function edit() {
    editing = true
    await tick()
    input?.focus({ preventScroll: true })
    input?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }

  async function finish() {
    editing = false
    await tick()
    editButton?.focus({ preventScroll: true })
  }

  async function copy() {
    if (!await writeTextToClipboard(code)) {
      notifyWarning(uiM('markdown_copy_failed'))
      return
    }
    copied = true
    clearTimeout(feedback)
    feedback = setTimeout(() => copied = false, 1600)
  }

  onMount(() => {
    if (inserted) {
      void edit()
      input?.select()
    }
  })
  onDestroy(() => clearTimeout(feedback))

  // 合并快速输入，较早请求的结果不得覆盖新版本或已销毁的图表。
  $effect(() => {
    const source = code
    failed = false
    pending = false
    if (!mermaid || !remoteImages || !source.trim()) {
      diagram = ''
      return
    }
    let valid = true
    pending = true
    const timer = setTimeout(async () => {
      try {
        const svg = await renderMermaidDiagram(source)
        if (valid)
          diagram = svg
      }
      catch {
        if (valid) {
          failed = true
          diagram = ''
        }
      }
      finally {
        if (valid)
          pending = false
      }
    }, 240)
    return () => {
      valid = false
      clearTimeout(timer)
    }
  })
</script>

<div class='fence'>
  <div class='bar'>
    <select aria-label={uiM('markdown_fence_language')} bind:value={language}>
      <option value=''>{uiM('markdown_fence_plain')}</option>
      {#if language && !languages.includes(language)}<option value={language}>{language}</option>{/if}
      {#each languages as name (name)}
        <option value={name}>{name}</option>
      {/each}
    </select>
    {#if showCopyButton}
      <button type='button' onclick={copy} title={uiM('markdown_copy_code')} aria-label={copied
        ? uiM('markdown_copied')
        : uiM('markdown_copy_code')}>
        <span class={copied ? 'icon-[tabler--check]' : 'icon-[tabler--copy]'}></span>
      </button>
    {/if}
    <button type='button' class='edit' data-edit-source bind:this={editButton} aria-label={editLabel} title={editLabel}
            onclick={() => editing
              ? finish()
              : edit()} aria-pressed={editing}>
      <span class={editing ? 'icon-[tabler--check]' : 'icon-[tabler--pencil]'}></span>
      <span class='edit-label'>{editLabel}</span>
    </button>
  </div>
  <div class={[
    'body',
    { split: mermaid && editing && remoteImages },
  ]}>
    {#if editing || !mermaid || !remoteImages}
      <div class='source'>
        {#if !editing}
          <button type='button' class='display hai-hl' aria-label={mermaid
            ? uiM('markdown_diagram_source')
            : uiM('markdown_fence_source')} onclick={edit}>
            {#if highlighted}
              <!-- eslint-disable-next-line svelte/no-at-html-tags -- 仅显示 Shiki 转义后的高亮片段 -->
              {@html highlighted}
            {:else}{code || uiM('markdown_fence_edit')}{/if}
          </button>
        {/if}
        <textarea bind:this={input} hidden={!editing} bind:value={code} spellcheck='false' wrap='soft'
                  rows={Math.min(15, Math.max(4, code.split('\n').length + 1))}
                  aria-label={mermaid
                    ? uiM('markdown_diagram_source')
                    : uiM('markdown_fence_source')}
                  onkeydown={(event) => {
                    if (event.key === 'Escape' && !event.isComposing) {
                      event.stopPropagation()
                      event.preventDefault()
                      void finish()
                    }
                  }}></textarea>
        {#if mermaid && !remoteImages}
          <div class='hint'>{uiM('markdown_diagram_private')}</div>
        {/if}
      </div>
    {/if}
    {#if mermaid && remoteImages}
      <div class='diagram' role='region' aria-label={uiM('markdown_diagram_preview')} aria-busy={pending}>
        {#if failed}
          <span role='status' class='text-error'>{uiM('markdown_diagram_invalid')}</span>
        {:else if diagram}
          <!-- eslint-disable-next-line svelte/no-at-html-tags -- 仅显示严格模式渲染的 Mermaid SVG -->
          {@html diagram}
        {:else}
          <span>{pending
            ? uiM('markdown_diagram_pending')
            : uiM('markdown_diagram_preview')}</span>
        {/if}
      </div>
    {/if}
  </div>
</div>

<style>
  .fence {
    container-type: inline-size;
    font: 500 .8125rem/1.5 var(--font-sans, sans-serif);
    color: var(--color-base-content);
    border-radius: var(--radius-box);
    overflow: hidden;
    border: 1px solid var(--color-base-300);
    background: var(--color-base-100);
  }
  .bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: .25rem;
    background: var(--color-base-200);
    padding: .375rem .5rem;
    border-bottom: 1px solid var(--color-base-300);
  }
  .bar button, select {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: .35rem;
    min-height: 2rem;
    min-width: 2rem;
    padding-inline: .5rem;
    cursor: pointer;
    border-radius: var(--radius-field);
  }
  select { max-width: min(11rem, 100%); margin-inline-end: auto; }
  .bar button:hover, select:hover { background: var(--color-base-100); }
  .bar .edit { color: color-mix(in oklab, var(--color-primary) 65%, var(--color-base-content)); }
  .bar span:not(.edit-label) { width: 1rem; height: 1rem; }
  .body { display: grid; grid-template-columns: minmax(0, 1fr); }
  .display, textarea {
    width: 100%;
    padding: 1rem;
    font: 400 .875rem/1.65 var(--font-mono, monospace);
    tab-size: 2;
    white-space: pre-wrap;
    overflow: auto;
    text-align: left;
    overflow-wrap: anywhere;
    vertical-align: top;
  }
  textarea { resize: vertical; min-height: 6rem; }
  .display {
    cursor: text;
    max-height: 24rem;
    --hai-hl-foreground: var(--color-base-content);
    --hai-hl-token-keyword: color-mix(in oklab, var(--color-primary) 74%, var(--color-base-content));
    --hai-hl-token-string: color-mix(in oklab, var(--color-success) 56%, var(--color-base-content));
    --hai-hl-token-string-expression: var(--hai-hl-token-string);
    --hai-hl-token-constant: color-mix(in oklab, var(--color-warning) 55%, var(--color-base-content));
    --hai-hl-token-comment: color-mix(in oklab, var(--color-base-content) 68%, transparent);
    --hai-hl-token-function: color-mix(in oklab, var(--color-info) 58%, var(--color-base-content));
    --hai-hl-token-parameter: color-mix(in oklab, var(--color-secondary) 68%, var(--color-base-content));
    --hai-hl-token-punctuation: var(--hai-hl-token-comment);
    --hai-hl-token-link: var(--hai-hl-token-keyword);
  }
  :is(button,textarea,select):focus-visible { outline: 2px solid var(--hai-focus-color); outline-offset: -2px; }
  .diagram { display: grid; place-items: center; min-height: 7rem; padding: 1rem; overflow: auto; border-top: 1px solid var(--color-base-300); }
  .diagram:has(:global(svg)) { background: white; }
  .diagram :global(svg) { display: block; width: 100%; max-height: 22rem; height: auto; }
  .hint { padding: .25rem 1rem .625rem; color: color-mix(in oklab, var(--color-base-content) 70%, transparent); }
  @container (max-width: 18rem) {
    .bar { flex-wrap: nowrap; }
    .bar select { min-width: 0; flex: 1; }
    .edit-label { display: none; }
    .display, textarea { padding: .75rem; }
    .diagram { padding: .5rem; }
  }
  @container (min-width: 38rem) {
    .split { grid-template-columns: 1fr 1fr; }
    .split .diagram { border-top: 0; border-inline-start: 1px solid var(--color-base-300); }
  }
  @media (pointer: coarse) {
    .bar button, select { min-height: var(--hai-touch-target-min); }
  }
</style>
