<script lang='ts'>
  import type { DocNavigation, DocumentPageData } from '#lib/docs-types.js'
  import { afterNavigate, goto } from '$app/navigation'
  import { resolve } from '$app/paths'
  import DesignLab from '#lib/components/design/DesignLab.svelte'
  import DocTree from '#lib/components/DocTree.svelte'
  import StaticMarkdown from '#lib/components/StaticMarkdown.svelte'
  import { chapterRoute, docSlug, localizedDocSlug } from '#lib/doc-links.js'
  import * as m from '#lib/paraglide/messages.js'

  const { data, navigation }: { data: DocumentPageData, navigation: DocNavigation } = $props()
  const nodes = $derived(data.design ? navigation.design : navigation.sections)
  const menu = $derived(data.design
    ? m.site_design_navigation()
    : m.site_doc_navigation())
  const hasScreenshots = $derived(data.document.sections.some(section => section.sanitized.includes('<img ')))
  let mobileNavigation: HTMLDetailsElement
  afterNavigate(() => {
    const component = data.componentLinks?.[window.location.hash]
    if (component) {
      void goto(resolve('/ui/[...slug]', {
        slug: localizedDocSlug(component, data.document.locale),
      }), { replaceState: true })
    }
    if (mobileNavigation)
      mobileNavigation.open = false
    // 异步挂载的登录示例会自动聚焦。让键盘从读者打开的小节开始，保留浏览器的滚动位置。
    if (data.design && document.activeElement === document.body) {
      const section = data.document.sections.find(({ id }) => id && `#${encodeURIComponent(id)}` === window.location.hash)
      const target = document.getElementById(section?.id ?? 'main-content')
      if (target) {
        target.tabIndex = -1
        target.focus({ preventScroll: true })
      }
    }
  })
</script>

<svelte:head>
  <title>{data.document.title} · hai-framework</title>
  <meta name='description' content={data.document.description} />
</svelte:head>

{#snippet source()}
  <a href={data.document.sourceUrl} target='_blank' rel='external noopener noreferrer'>{m.site_edit_page()} ↗</a>
{/snippet}

<div class={[
  'documentation-shell',
  { 'design-guide': data.design },
]}>
  <aside class='documentation-sidebar'><nav aria-label={menu}><p class='sidebar-label'>{data.design
    ? m.site_design()
    : m.site_docs()}</p><DocTree {nodes} locale={data.document.locale} /></nav></aside>
  <div class='document-column'>
    <details bind:this={mobileNavigation} class='mobile-doc-navigation'><summary>{menu}</summary><nav aria-label={menu}><DocTree {nodes} locale={data.document.locale} /></nav></details>
    {#if !data.design}<div class='document-meta'>{@render source()}</div>{/if}
    {#if data.document.locale !== data.document.sourceLocale || data.document.partialTranslation}
      <p class='document-translation-note'>
        {data.document.partialTranslation
          ? m.site_translation_partial()
          : m.site_translation_missing()}
        <a href={resolve(data.design ? '/design/[...slug]' : '/docs/[...slug]', {
          slug: chapterRoute(docSlug(data.document.file, 'zh-CN'), 'zh-CN').slug,
        })}>{m.site_translation_original()}</a>
      </p>
    {/if}
    {#if hasScreenshots}<p class='document-image-hint'>{m.site_screenshot_hint()}</p>{/if}
    <article class={[
      'documentation-content',
      { 'documentation-home': docSlug(data.document.file, 'zh-CN') === '' },
    ]} lang={data.document.sourceLocale}>
      {#each data.document.sections as section, index (index)}
        <section id={section.id}>
          <StaticMarkdown sanitized={section.sanitized} />
          {#if section.lab}
            {#key section.lab}
              <DesignLab lab={section.lab} />
              <details class='design-reference'>
                <summary class='cursor-pointer py-3 text-sm font-semibold text-primary'>{m.design_reference()}</summary>
                {#if section.lab.reference.includes('<img ')}<p class='document-image-hint'>{m.site_screenshot_hint()}</p>{/if}
                <StaticMarkdown sanitized={section.lab.reference} />
              </details>
            {/key}
          {/if}
        </section>
      {/each}
    </article>
    {#if data.design}<div class='document-meta'>{@render source()}</div>{/if}
    <p class='document-end'>{m.site_docs_feedback()} <a href='https://github.com/hai-series/hai-framework/issues' target='_blank' rel='noopener noreferrer'>GitHub Issues ↗</a></p>
  </div>
  <aside class='document-outline'><nav aria-label={m.site_on_this_page()}><p class='sidebar-label'>{m.site_on_this_page()}</p><ul lang={data.document.sourceLocale}>{#each data.document.headings as heading (heading.id)}<li class={{ 'heading-child': heading.depth === 3 }}><a href={`#${heading.id}`}>{heading.title}</a></li>{/each}</ul></nav></aside>
</div>
