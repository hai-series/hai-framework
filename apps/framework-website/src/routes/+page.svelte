<script lang='ts'>
  import { asset, resolve } from '$app/paths'
  import { MarkdownRenderer } from '@h-ai/ui'
  import { localizedDocSlug } from '#lib/doc-links.js'
  import * as m from '#lib/paraglide/messages.js'
  import { getLocale } from '#lib/paraglide/runtime.js'

  const locale = getLocale()
  const orderCommand = 'hai create order-console --type fullstack --frontends web --defaults'
  const install = [
    '```sh',
    'pnpm add -g @h-ai/cli@latest',
    orderCommand,
    'cd order-console',
    'pnpm dev',
    '```',
  ].join('\n')
  const lessonLinks = [
    { slug: 'getting-started/create', label: m.site_lesson_create, icon: 'icon-[tabler--terminal-2]' },
    { slug: 'getting-started/kit', label: m.site_lesson_app, icon: 'icon-[tabler--list-details]' },
    { slug: 'getting-started/acp-tools', label: m.site_lesson_ai, icon: 'icon-[tabler--sparkles]' },
    { slug: 'getting-started/build', label: m.site_lesson_release, icon: 'icon-[tabler--package]' },
  ]
  const features = [
    {
      icon: 'icon-[tabler--layout-grid]',
      title: m.site_feature_apps,
      body: m.site_feature_apps_body,
      slug: 'getting-started/create',
    },
    {
      icon: 'icon-[tabler--settings]',
      title: m.site_feature_config,
      body: m.site_feature_config_body,
      slug: 'development/data',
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
      icon: 'icon-[tabler--components]',
      title: m.site_feature_ui,
      body: m.site_feature_ui_body,
      slug: 'development/frontend-backend',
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
      command: orderCommand,
    },
    // 手册截图由 Vite 插件从 docs/usage 发射，未进入 public 静态文件类型目录。
    {
      id: 'website',
      title: m.site_preview_website,
      body: m.site_preview_website_body,
      image: `${resolve('/').replace(/\/$/, '')}/guide-images/website-static-contact-warning.png`,
      width: 1280,
      height: 720,
      command: 'hai create my-site --type website --defaults',
    },
    {
      id: 'admin',
      title: m.site_preview_admin,
      body: m.site_preview_admin_body,
      image: asset('template-previews/admin-login.png'),
      width: 1280,
      height: 720,
      command: 'hai create my-admin --type admin --defaults',
    },
    {
      id: 'mobile',
      title: m.site_preview_mobile,
      body: m.site_preview_mobile_body,
      image: asset('template-previews/mobile-login.png'),
      width: 390,
      height: 933,
      command: 'hai create my-mobile --type mobile-app --defaults',
    },
  ]
</script>

<svelte:head>
  <title>hai-framework — {m.site_tagline()}</title>
  <meta name='description' content={m.site_description()} />
  <meta property='og:title' content='hai-framework' />
  <meta property='og:description' content={m.site_description()} />
  <link rel='canonical' href='https://framework.hai-infra.com/' />
</svelte:head>

<div class='home-shell'>
  <section class='home-hero' aria-labelledby='home-heading'>
    <div class='hero-copy'>
      <p class='hero-kicker'><span aria-hidden='true'></span>{m.site_open_source()}</p>
      <h1 id='home-heading'>{m.site_headline()}<span>{m.site_headline_finish()}</span></h1>
      <p class='hero-description'>{m.site_description()}</p>
      <div class='hero-actions'>
        <a class='btn btn-primary hero-start' href={resolve('/docs/[...slug]', {
          slug: localizedDocSlug('getting-started/create', locale),
        })}>{m.site_start()} <span class='icon-[tabler--arrow-right] size-4' aria-hidden='true'></span></a>
        <a class='btn hero-docs' href={resolve('/docs/[...slug]', {
          slug: localizedDocSlug('', locale),
        })}>{m.site_read_docs()}</a>
      </div>
      <ul class='hero-stack' aria-label={m.site_stack()}>
        <li>TypeScript</li><li>SvelteKit</li><li>Node.js</li>
      </ul>
    </div>
    <figure class='hero-preview'>
      <div class='hero-window'>
        <div class='window-bar' aria-hidden='true'>
          <span class='window-dots'></span><span>hai / fullstack</span><span class='icon-[tabler--layout-dashboard] size-4'></span>
        </div>
        <img src={previews[0].image} alt={m.site_hero_image_alt()} width={previews[0].width} height={previews[0].height} fetchpriority='high' />
      </div>
      <figcaption><span class='icon-[tabler--photo] size-4' aria-hidden='true'></span>{m.site_hero_image_caption()}</figcaption>
    </figure>
  </section>

  <section class='home-section tutorial-band' aria-labelledby='tutorial'>
    <div class='tutorial-copy'>
      <h2 id='tutorial'>{m.site_tutorial_title()}</h2>
      <p>{m.site_tutorial_body()}</p>
      <ol class='lesson-grid'>
        {#each lessonLinks as lesson (lesson.slug)}
          <li>
            <a href={resolve('/docs/[...slug]', {
              slug: localizedDocSlug(lesson.slug, locale),
            })}>
              <span class={lesson.icon} aria-hidden='true'></span>
              {lesson.label()}
              <span class='icon-[tabler--arrow-up-right] lesson-arrow' aria-hidden='true'></span>
            </a>
          </li>
        {/each}
      </ol>
    </div>
    <div class='install-panel'>
      <div class='panel-heading'><span class='icon-[tabler--terminal-2] size-4' aria-hidden='true'></span>{m.site_terminal()}</div>
      <MarkdownRenderer content={install} />
      <p>{m.site_install_note()}</p>
    </div>
  </section>

  <section class='home-section' aria-labelledby='capabilities'>
    <div class='section-intro'><h2 id='capabilities'>{m.site_capabilities()}</h2><p>{m.site_capabilities_body()}</p></div>
    <div class='feature-grid'>
      {#each features as feature (feature.icon)}
        <article class='feature-card'><span class='feature-icon' aria-hidden='true'><span class={feature.icon}></span></span><h3>{feature.title()}</h3><p>{feature.body()}</p><a aria-label={`${m.site_learn_more()} · ${feature.title()}`} href={resolve('/docs/[...slug]', {
          slug: localizedDocSlug(feature.slug, locale),
        })}>{m.site_learn_more()} <span aria-hidden='true'>→</span></a></article>
      {/each}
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

  <section class='home-section reading-paths' aria-labelledby='paths'>
    <div><h2 id='paths'>{m.site_paths()}</h2><p>{m.site_paths_body()}</p></div>
    <div class='path-grid'>
      <a href={resolve('/docs/[...slug]', {
        slug: localizedDocSlug('development', locale),
      })}><strong>{m.site_path_developer()}</strong><span>{m.site_path_developer_body()}</span><span aria-hidden='true'>↗</span></a>
      <a href={resolve('/docs/[...slug]', {
        slug: localizedDocSlug('configuration', locale),
      })}><strong>{m.site_path_configuration()}</strong><span>{m.site_path_configuration_body()}</span><span aria-hidden='true'>↗</span></a>
      <a href={resolve('/docs/[...slug]', {
        slug: localizedDocSlug('governance/security-review', locale),
      })}><strong>{m.site_path_security()}</strong><span>{m.site_path_security_body()}</span><span aria-hidden='true'>↗</span></a>
    </div>
  </section>

  <section class='community-panel'><div><h2>{m.site_community()}</h2><p>{m.site_community_body()}</p></div><a class='btn btn-outline' href='https://github.com/hai-series/hai-framework/issues' target='_blank' rel='noopener noreferrer'>{m.site_view_repository()} ↗</a></section>
</div>
