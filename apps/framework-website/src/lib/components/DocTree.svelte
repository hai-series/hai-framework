<script lang='ts'>
  import type { DocLocale } from '#lib/doc-links.js'
  import type { DocNode } from '#lib/docs-types.js'
  import { afterNavigate } from '$app/navigation'
  import { resolve } from '$app/paths'
  import { page } from '$app/state'
  import { onMount } from 'svelte'
  import { chapterRoute, docLink, docSlug, docTitle } from '#lib/doc-links.js'
  import * as m from '#lib/paraglide/messages.js'

  // Vite 配置固定 paths.relative=false，HTTP 前缀不会随 SSR 页面深度改变。
  const base = resolve('/').replace(/\/$/, '')

  const { nodes, locale }: { nodes: DocNode[], locale: DocLocale } = $props()
  let chapterTree: HTMLDivElement
  const current = $derived(page.url.pathname.replace(/\/$/, ''))
  function isCurrent(node: DocNode): boolean {
    return current === docLink(node.path, base, locale).replace(/\/$/, '')
  }

  function target(file: string) {
    const { area, slug } = chapterRoute(docSlug(file, 'zh-CN'), locale)
    const route = area === 'design'
      ? '/design/[...slug]'
      : '/docs/[...slug]'
    return [
      route,
      { slug },
    ] as const
  }

  function currentPath(items: DocNode[]): string[] {
    for (const item of items) {
      if (isCurrent(item))
        return [item.id]
      const childPath = currentPath(item.children ?? [])
      if (childPath.length)
        return [item.id, ...childPath]
    }
    return []
  }
  const activeSections = $derived(new Set(currentPath(nodes)))

  // 仅滚动目录自己的容器，避免 scrollIntoView 同时改变正文的锚点位置。
  function revealCurrent() {
    const container = chapterTree.closest<HTMLElement>('.documentation-sidebar, .mobile-doc-navigation nav')
    const currentLink = chapterTree.querySelector('a[aria-current="page"]')
    if (!container?.clientHeight || !currentLink)
      return
    const list = container.getBoundingClientRect()
    const link = currentLink.getBoundingClientRect()
    if (link.top < list.top || link.bottom > list.bottom)
      container.scrollTop += link.top - list.top - (list.height - link.height) / 2
  }

  onMount(() => {
    const mobile = chapterTree.closest('details.mobile-doc-navigation')
    mobile?.addEventListener('toggle', revealCurrent)
    return () => mobile?.removeEventListener('toggle', revealCurrent)
  })

  afterNavigate(() => {
    // 搜索返回当前页时也展开所在分组，不滚动正文或打断锚点。
    for (const group of chapterTree.querySelectorAll<HTMLDetailsElement>('details[data-doc-section]'))
      group.open = activeSections.has(group.dataset.docSection ?? '')
    revealCurrent()
  })
</script>

{#snippet chapterLink(item: DocNode, label: string, topLevel = false)}
  <a class={{
    'doc-active': isCurrent(item),
    'doc-section': topLevel,
  }} href={resolve(...target(item.path))} aria-current={isCurrent(item)
    ? 'page'
    : undefined}>{label}</a>
{/snippet}

{#snippet branch(items: DocNode[], depth: number)}
  <ul class={{ 'doc-chapter-list': depth === 0, 'doc-subtree': depth > 0 }}>
    {#each items as item (item.id)}
      <li>
        {#if item.children?.length}
          <details class={{
            'doc-chapter': depth === 0,
            'doc-branch': depth > 0,
            'doc-chapter-current': activeSections.has(item.id),
          }} open={activeSections.has(item.id)} data-doc-section={item.id}>
            <summary>{docTitle(item, locale)}</summary>
            {@render chapterLink(item, item.path.startsWith('function/') && item.path !== 'function/README.md'
              ? m.site_package_api()
              : m.site_chapter_overview())}
            {@render branch(item.children, depth + 1)}
          </details>
        {:else}
          {@render chapterLink(item, docTitle(item, locale), depth === 0)}
        {/if}
      </li>
    {/each}
  </ul>
{/snippet}

<div bind:this={chapterTree} class='doc-chapters'>
  {@render branch(nodes, 0)}
</div>
