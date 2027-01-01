<script lang='ts'>
  import type { PageProps } from './$types'
  import { asset, resolve } from '$app/paths'
  import { onMount } from 'svelte'
  import CopyCode from '#lib/components/CopyCode.svelte'
  import { docSlug, docTitle, localizedDocSlug } from '#lib/doc-links.js'
  import * as m from '#lib/paraglide/messages.js'
  import { baseLocale, getLocale } from '#lib/paraglide/runtime.js'

  const { data }: PageProps = $props()
  const locale = getLocale()
  // 首页和使用手册共用 Vite 发射的原图。
  const images = `${resolve('/').replace(/\/$/, '')}/guide-images`
  const chapterIcons = new Map([
    ['getting-started', 'icon-[tabler--rocket]'],
    ['tutorials', 'icon-[tabler--book-2]'],
    ['development', 'icon-[tabler--code]'],
    ['reference', 'icon-[tabler--books]'],
    ['operations', 'icon-[tabler--cloud-upload]'],
    ['governance', 'icon-[tabler--git-pull-request]'],
  ])
  const cli = 'pnpm dlx @h-ai/cli@latest'
  const fullstackCommand = `${cli} create my-app --type fullstack --frontends web --defaults`
  const commands = [fullstackCommand, 'cd my-app', 'pnpm dev']
  // 静态首页按默认语言预渲染。Svelte 水合时会保留已有的 img.src，挂载后再同步用户选择的语言。
  let imageLocale = $state<typeof locale>(baseLocale)
  onMount(() => {
    imageLocale = locale
  })
  const features = $derived([
    {
      id: 'clients',
      icon: 'icon-[tabler--devices]',
      label: m.site_feature_clients,
      title: m.site_clients_title,
      body: m.site_feature_clients_body,
      image: `${images}/terminals.${imageLocale}.png`,
      alt: m.site_clients_image,
      caption: m.site_clients_caption,
      width: 2340,
      height: 903,
      links: [
        { title: m.site_targets, slug: 'function/cli', hash: '#cli-projects-arguments' },
        { title: m.site_build_native, slug: 'getting-started/build', hash: '#native-builds' },
      ],
    },
    {
      id: 'fullstack',
      icon: 'icon-[tabler--stack-2]',
      label: m.site_feature_contract,
      title: m.site_contract_title,
      body: m.site_feature_contract_body,
      image: `${images}/fullstack-order.${imageLocale}.png`,
      alt: m.site_contract_image,
      caption: m.site_contract_caption,
      width: 2720,
      height: 1300,
      links: [
        { title: m.site_order_tutorial, slug: 'getting-started/tutorial', hash: '' },
        { title: m.site_api_guide, slug: 'development/frontend-backend', hash: '' },
        { title: m.site_access_guide, slug: 'development/authentication', hash: '' },
      ],
    },
    {
      id: 'ai-agent',
      icon: 'icon-[tabler--sparkles]',
      label: m.site_feature_ai,
      title: m.site_ai_title,
      body: m.site_feature_ai_body,
      image: `${images}/runtime-agent.${imageLocale}.png`,
      alt: m.site_ai_image,
      caption: m.site_ai_caption,
      width: 1430,
      height: 755,
      links: [
        { title: m.site_run_agent, slug: 'function/agent', hash: '#quick-start' },
        { title: m.site_add_tool, slug: 'getting-started/acp-tools', hash: '#order-tool' },
        { title: m.site_model_guide, slug: 'development/ai', hash: '' },
      ],
    },
  ])
  const previews = $derived([
    {
      id: 'fullstack',
      title: m.site_preview_fullstack,
      body: m.site_preview_fullstack_body,
      image: asset('template-previews/fullstack-users.png'),
      width: 1280,
      height: 720,
      command: fullstackCommand,
    },
    {
      id: 'website',
      title: m.site_preview_website,
      body: m.site_preview_website_body,
      image: `${images}/website-static-contact-warning.png`,
      width: 1280,
      height: 720,
      command: `${cli} create my-site --type website --defaults`,
    },
    {
      id: 'admin',
      title: m.site_preview_admin,
      body: m.site_preview_admin_body,
      image: asset('template-previews/admin-login.png'),
      width: 1280,
      height: 720,
      command: `${cli} create my-admin --type admin --defaults`,
    },
    {
      id: 'mobile',
      title: m.site_preview_mobile,
      body: m.site_preview_mobile_body,
      image: asset('template-previews/mobile-login.png'),
      width: 390,
      height: 933,
      command: `${cli} create my-mobile --type mobile-app --defaults`,
    },
  ])
</script>

<svelte:head>
  <title>Hai Framework · {m.site_headline()} {m.site_platforms()}</title>
  <meta name='description' content={m.site_description()} />
  <meta property='og:title' content={`Hai Framework · ${m.site_headline()} ${m.site_platforms()}`} />
  <meta property='og:image' content={`https://framework.hai-infra.com${images}/runtime-agent.${imageLocale}.png`} />
  <meta property='og:image:alt' content={m.site_ai_image()} />
  <meta property='og:description' content={m.site_description()} />
  <link rel='canonical' href='https://framework.hai-infra.com/' />
</svelte:head>

<div class='home-shell'>
  <section class='home-hero' aria-labelledby='home-heading'>
    <div class='hero-copy'>
      <p class='hero-stack'><span class='icon-[tabler--code] size-5' aria-hidden='true'></span>{m.site_stack()}</p>
      <h1 id='home-heading'>{m.site_headline()} <span>{m.site_platforms()}</span></h1>
      <p class='hero-description'>{m.site_description()}</p>
      <div class='hero-actions'>
        <a class='btn btn-primary hero-start' href="{resolve('/docs/[...slug]', {
          slug: localizedDocSlug('getting-started', locale),
        })}/">{m.site_start()} <span class='icon-[tabler--arrow-right] size-4' aria-hidden='true'></span></a>
        <a class='btn hero-docs' href="{resolve('/docs/[...slug]', {
          slug: localizedDocSlug('', locale),
        })}/">{m.site_read_docs()}</a>
        <a class='home-link' href="{resolve('/docs/[...slug]', {
          slug: localizedDocSlug('getting-started/package', locale),
        })}/">{m.site_add_package()} <span aria-hidden='true'>→</span></a>
      </div>
    </div>
    <section class='quickstart' aria-labelledby='install'>
      <div class='terminal-bar'>
        <h2 id='install'><span class='icon-[tabler--terminal-2] size-5' aria-hidden='true'></span>{m.site_terminal()}</h2>
        <CopyCode code={commands.join('\n')} />
      </div>
      <div class='terminal-commands'>
        {#each commands as command (command)}
          <code>
            {#each command.split(' ') as token, index (index)}
              {index ? ' ' : ''}<span class={{
                option: token.startsWith('--'),
              }}>{token}</span>
            {/each}
          </code>
        {/each}
      </div>
      <div class='terminal-note'>
        <p>{m.site_install_note()}</p>
        <a href="{resolve('/docs/[...slug]', {
          slug: localizedDocSlug('overview/environment', locale),
        })}/">{m.site_requirements()} <span aria-hidden='true'>→</span></a>
      </div>
    </section>
  </section>

  <nav class='chapter-nav' id='paths' aria-label={m.site_paths()}>
    {#each data.navigation.sections as chapter (chapter.id)}
      <a href="{resolve('/docs/[...slug]', {
        slug: docSlug(chapter.path, locale),
      })}/">
        <span class={chapterIcons.get(chapter.id)} aria-hidden='true'></span>
        {docTitle(chapter, locale)}
      </a>
    {/each}
  </nav>

  <section aria-labelledby='capabilities'>
    <h2 class='sr-only' id='capabilities'>{m.site_capabilities()}</h2>
    {#each features as feature (feature.id)}
      <article class='feature-story' id={feature.id}>
        <div class='feature-copy'>
          <p class='feature-label'><span class={feature.icon} aria-hidden='true'></span>{feature.label()}</p>
          <h3>{feature.title()}</h3>
          <p class='feature-description'>{feature.body()}</p>
          {#if feature.id === 'clients'}
            <code>--frontends web,app,desktop</code>
          {/if}
          <div class='feature-links'>
            {#each feature.links as link (link.slug)}
              <a class='home-link' href="{resolve('/docs/[...slug]', {
                slug: localizedDocSlug(link.slug, locale),
              })}/{link.hash}">{link.title()} <span aria-hidden='true'>→</span></a>
            {/each}
            {#if feature.id === 'fullstack'}
              <a class='home-link' href={`${images}/order-flow.${imageLocale}.svg`} target='_blank' rel='external noopener noreferrer'>{m.site_order_flow()} <span aria-hidden='true'>↗</span></a>
            {/if}
          </div>
        </div>
        <figure>
          <a href={feature.image} target='_blank' rel='external noopener noreferrer' aria-label={m.site_preview_open({
            name: feature.label(),
          })}>
            <img src={feature.image} alt={feature.alt()} width={feature.width} height={feature.height} loading='lazy' />
          </a>
          <figcaption>{feature.caption()}</figcaption>
        </figure>
      </article>
    {/each}
  </section>

  <section class='home-section' aria-labelledby='template-previews'>
    <div class='section-intro'><h2 id='template-previews'>{m.site_previews_title()}</h2><p>{m.site_previews_body()}</p></div>
    <div class='template-grid'>
      {#each previews as preview (preview.id)}
        <article class='template-card' data-template-preview={preview.id}>
          <a class='template-image-link' href={preview.image} target='_blank' rel='external noopener noreferrer' aria-label={m.site_preview_open({
            name: preview.title(),
          })}>
            <div class='template-image-frame'><img src={preview.image} alt={preview.title()} width={preview.width} height={preview.height} loading='lazy' /></div>
            <span class='template-image-action'>{m.site_preview_original()} <span aria-hidden='true'>↗</span></span>
          </a>
          <div class='template-card-copy'><h3>{preview.title()}</h3><p>{preview.body()}</p><code>{preview.command}</code></div>
        </article>
      {/each}
    </div>
    <p class='template-source-note'>{m.site_previews_note()}</p>
  </section>

  <section class='community-panel'><div><h2>{m.site_community()}</h2><p>{m.site_community_body()}</p></div><a class='btn btn-outline' href='https://github.com/hai-series/hai-framework/issues' target='_blank' rel='noopener noreferrer'>{m.site_view_repository()} ↗</a></section>
</div>
