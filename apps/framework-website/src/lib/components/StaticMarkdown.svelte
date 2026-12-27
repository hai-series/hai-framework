<script lang='ts'>
  // 仅接收页面服务端 ui.parseMarkdown 的输出，禁止传入原始文档、搜索或用户输入。
  const { sanitized }: { sanitized: string } = $props()

  function listen(node: HTMLDivElement) {
    node.addEventListener('click', copy)
    return () => node.removeEventListener('click', copy)
  }

  async function copy(event: MouseEvent) {
    const button = event.target instanceof Element && event.target.closest('button[data-copy-code]')
    if (!button || !navigator.clipboard)
      return
    const code = button.closest('.hai-md-code-block')?.querySelector('code')
    if (!code)
      return
    try {
      await navigator.clipboard.writeText(code.textContent ?? '')
      button.classList.add('hai-md-copied')
      window.setTimeout(() => button.classList.remove('hai-md-copied'), 2000)
    }
    catch {
      // 浏览器拒绝剪贴板权限时保留可手动选择的源代码。
    }
  }
</script>

<div class='hai-markdown' {@attach listen}>
  <!-- eslint-disable-next-line svelte/no-at-html-tags -- 服务端公共 Markdown 解析器已消毒 -->
  {@html sanitized}
</div>

<style>
  .hai-markdown {
    overflow-wrap: anywhere;
    line-height: 1.75;
  }
  .hai-markdown :global(:is(h1, h2, h3, h4, h5, h6)) {
    font-weight: 700;
    line-height: 1.35;
    margin-block: 1.5em 0.75em;
  }
  .hai-markdown :global(:is(p, table, blockquote, ul, ol, .hai-md-code-block)) {
    margin-block: 0.8em;
  }
  .hai-markdown :global(:is(ul, ol)) { padding-inline-start: 1.8em; }
  .hai-markdown :global(ul) { list-style: disc; }
  .hai-markdown :global(ol) { list-style: decimal; }
  .hai-markdown :global(blockquote) { border-inline-start: 3px solid var(--color-primary); padding-inline: 1rem; }
  .hai-markdown :global(:not(pre) > code) { background: var(--color-base-200); padding: 0.12em 0.3em; border-radius: 0.3rem; }
  .hai-markdown :global(:is(th, td)) { border: 1px solid var(--color-base-300); text-align: start; }
  .hai-markdown :global(th) { background: var(--color-base-200); }
  .hai-markdown :global(.hai-md-code-block) {
    background: var(--color-neutral);
    color: var(--color-neutral-content);
    border-radius: 0.75rem;
    --hai-hl-foreground: var(--color-neutral-content);
    --hai-hl-background: transparent;
    --hai-hl-token-keyword: oklch(0.7 0.15 280);
    --hai-hl-token-string: oklch(0.75 0.12 150);
    --hai-hl-token-string-expression: var(--hai-hl-token-string);
    --hai-hl-token-constant: oklch(0.78 0.12 70);
    --hai-hl-token-comment: color-mix(in oklab, currentColor 60%, transparent);
    --hai-hl-token-function: oklch(0.72 0.14 220);
    --hai-hl-token-parameter: oklch(0.72 0.12 35);
    --hai-hl-token-punctuation: color-mix(in oklab, currentColor 70%, transparent);
    --hai-hl-token-link: var(--hai-hl-token-keyword);
  }
  .hai-markdown :global(.hai-md-code-header) {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 0.45rem 1rem;
    font-size: 0.8rem;
  }
  .hai-markdown :global(.hai-md-copy-btn) { padding: 0.4rem; cursor: pointer; }
  .hai-markdown :global(.hai-md-copied) { color: var(--color-success); }
  .hai-markdown :global(pre) { white-space: pre-wrap; padding: 0.8rem 1rem; font-size: 0.875rem; tab-size: 2; }
</style>
