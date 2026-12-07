<script lang='ts'>
  import { asset, resolve } from '$app/paths'
  import { MarkdownRenderer } from '@h-ai/ui'
  import { localizedDocSlug } from '#lib/doc-links.js'
  import * as m from '#lib/paraglide/messages.js'
  import { getLocale } from '#lib/paraglide/runtime.js'

  const locale = getLocale()
  const cli = 'pnpm dlx @h-ai/cli@latest'
  const fullstackCommand = `${cli} create my-app --type fullstack --frontends web --defaults`
  const install = [
    '```sh',
    fullstackCommand,
    'cd my-app',
    'pnpm dev',
    '```',
  ].join('\n')
  const features = [
    {
      icon: 'icon-[tabler--terminal-2]',
      title: m.site_feature_apps,
      body: m.site_feature_apps_body,
      slug: 'getting-started',
    },
    {
      icon: 'icon-[tabler--devices]',
      title: m.site_feature_contract,
      body: m.site_feature_contract_body,
      slug: 'development/frontend-backend',
    },
    {
      icon: 'icon-[tabler--shield-check]',
      title: m.site_feature_security,
      body: m.site_feature_security_body,
      slug: 'development/authentication',
    },
    {
      icon: 'icon-[tabler--sparkles]',
      title: m.site_feature_ai,
      body: m.site_feature_ai_body,
      slug: 'development/ai',
    },
    {
      icon: 'icon-[tabler--settings]',
      title: m.site_feature_config,
      body: m.site_feature_config_body,
      slug: 'configuration',
    },
    {
      icon: 'icon-[tabler--package]',
      title: m.site_feature_delivery,
      body: m.site_feature_delivery_body,
      slug: 'operations/deployment',
    },
  ]
  const previews = [
    {
      id: 'fullstack',
      title: m.site_preview_fullstack,
      body: m.site_preview_fullstack_body,
      image: asset('template-previews/fullstack-users.png'),
      width: 1280,
      height: 720,
      command: fullstackCommand,
    },
    // 手册截图由 Vite 插件从 docs/usage 发射，未进入 public 静态文件类型目录。
    {
      id: 'website',
      title: m.site_preview_website,
      body: m.site_preview_website_body,
      image: `${resolve('/').replace(/\/$/, '')}/guide-images/website-static-contact-warning.png`,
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
  ]
</script>

<svelte:head>
  <title>hai-framework — {m.site_headline()}</title>
  <meta name='description' content={m.site_description()} />
  <meta property='og:title' content='hai-framework' />
  <meta property='og:description' content={m.site_description()} />
  <link rel='canonical' href='https://framework.hai-infra.com/' />
</svelte:head>

<div class='home-shell'>
  <section class='home-hero' aria-labelledby='home-heading'>
    <div class='hero-copy'>
      <h1 id='home-heading'>{m.site_headline()}</h1>
      <p class='hero-description'>{m.site_description()}</p>
      <div class='hero-actions'>
        <a class='btn btn-primary hero-start' href={resolve('/docs/[...slug]', {
          slug: localizedDocSlug('getting-started', locale),
        })}>{m.site_start()} <span class='icon-[tabler--arrow-right] size-4' aria-hidden='true'></span></a>
        <a class='btn hero-docs' href={resolve('/docs/[...slug]', {
          slug: localizedDocSlug('', locale),
        })}>{m.site_read_docs()}</a>
      </div>
    </div>
    <div class='install-panel'>
      <h2 class='panel-heading'><span class='icon-[tabler--terminal-2] size-4' aria-hidden='true'></span>{m.site_terminal()}</h2>
      <MarkdownRenderer content={install} />
      <p>{m.site_install_note()}</p>
    </div>
  </section>

  <section class='home-section' aria-labelledby='capabilities'>
    <h2 id='capabilities'>{m.site_capabilities()}</h2>
    <div class='feature-grid'>
      {#each features as feature (feature.icon)}
        <article class='feature-card'><span class='feature-icon' aria-hidden='true'><span class={feature.icon}></span></span><h3>{feature.title()}</h3><p>{feature.body()}</p><a aria-label={`${m.site_learn_more()} · ${feature.title()}`} href={resolve('/docs/[...slug]', {
          slug: localizedDocSlug(feature.slug, locale),
        })}>{m.site_learn_more()} <span aria-hidden='true'>→</span></a></article>
      {/each}
    </div>
  </section>

  <section class='home-section' aria-labelledby='paths'>
    <h2 id='paths'>{m.site_paths()}</h2>
    <div class='path-grid'>
      <a href={resolve('/docs/[...slug]', {
        slug: localizedDocSlug('development', locale),
      })}><strong>{m.site_path_developer()}</strong><span>{m.site_path_developer_body()}</span><span aria-hidden='true'>↗</span></a>
      <a href={resolve('/docs/[...slug]', {
        slug: localizedDocSlug('reference', locale),
      })}><strong>{m.site_path_reference()}</strong><span>{m.site_path_reference_body()}</span><span aria-hidden='true'>↗</span></a>
      <a href={resolve('/docs/[...slug]', {
        slug: localizedDocSlug('operations', locale),
      })}><strong>{m.site_path_operations()}</strong><span>{m.site_path_operations_body()}</span><span aria-hidden='true'>↗</span></a>
    </div>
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
