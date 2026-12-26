<script lang='ts'>
  import type { Snippet } from 'svelte'
  /**
   * 企业官网根布局
   */
  import { browser } from '$app/env'
  import { resolve } from '$app/paths'
  import { LanguageSwitch, PageLayout, ThemeSelector, ui } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'
  import { getLocale, setLocale } from '#lib/paraglide/runtime.js'
  import '../app.css'

  interface Props {
    children: Snippet
  }

  const { children }: Props = $props()

  let currentTheme = $state('corporate')
  let currentLocale = $state<'zh-CN' | 'en-US' | 'ja-JP'>('zh-CN')

  const navItems = $derived([
    {
      href: resolve('/'),
      label: m.nav_home(),
    },
    {
      href: resolve('about'),
      label: m.nav_about(),
    },
    {
      href: resolve('services'),
      label: m.nav_services(),
    },
    {
      href: resolve('news'),
      label: m.nav_news(),
    },
    {
      href: resolve('contact'),
      label: m.nav_contact(),
    },
    {
      href: resolve('partners'),
      label: m.nav_partner(),
    },
  ])

  function handleLanguageChange(lang: string) {
    if (lang !== 'zh-CN' && lang !== 'en-US' && lang !== 'ja-JP') {
      return
    }

    currentLocale = lang
    ui.setGlobalLocale(lang)
    setLocale(lang)
  }

  function handleThemeChange(theme: string) {
    currentTheme = theme
    ui.applyTheme(theme)
  }

  $effect(() => {
    if (!browser) {
      return
    }

    const savedLocale = getLocale()
    const savedTheme = ui.getSavedTheme()

    currentLocale = savedLocale as 'zh-CN' | 'en-US' | 'ja-JP'
    currentTheme = savedTheme

    ui.setGlobalLocale(savedLocale)
    ui.applyTheme(savedTheme, false)
  })
</script>

<PageLayout mainClass='bg-base-100'>
  {#snippet header()}
    <header class='sticky top-0 z-50 border-b border-base-200/80 bg-base-100/90 backdrop-blur'>
      <div class='navbar mx-auto w-full max-w-[120rem] px-4 lg:px-8'>
        <div class='flex-1'>
          <a href={resolve('/')} class='text-lg lg:text-xl font-semibold tracking-wide'>
            {m.brand()}
          </a>
        </div>

        <nav class='hidden lg:flex'>
          <ul class='menu menu-horizontal px-1'>
            {#each navItems as item (item.href)}
              <li><!-- eslint-disable svelte/no-navigation-without-resolve -- 菜单字段已由 resolve 生成完整挂载地址；规则无法追踪派生/筛选后的集合，不能二次添加前缀。 -->
                <a href={item.href}>{item.label}</a>
                <!-- eslint-enable svelte/no-navigation-without-resolve --></li>
            {/each}
          </ul>
        </nav>

        <div class='flex items-center gap-2'>
          <ThemeSelector
            currentTheme={currentTheme}
            onchange={handleThemeChange}
            showPreview={false}
            grouped
            class='hidden md:block'
          />

          <LanguageSwitch
            currentLanguage={currentLocale}
            onchange={handleLanguageChange}
            class='hidden sm:block'
          />

          <a href={resolve('partners/admin/login')} class='btn btn-sm btn-outline hidden md:inline-flex'>
            {m.nav_partner_admin()}
          </a>

          <div class='dropdown dropdown-end lg:hidden'>
            <button type='button' class='btn btn-ghost btn-square' aria-label={m.layout_menu()}>
              <svg xmlns='http://www.w3.org/2000/svg' fill='none' viewBox='0 0 24 24' class='inline-block w-5 h-5 stroke-current'><path stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M4 6h16M4 12h16M4 18h16'></path></svg>
            </button>
            <ul class='menu menu-sm dropdown-content bg-base-100 rounded-box z-10 mt-3 w-64 p-2 shadow border border-base-200'>
              {#each navItems as item (item.href)}
                <li><!-- eslint-disable svelte/no-navigation-without-resolve -- 菜单字段已由 resolve 生成完整挂载地址；规则无法追踪派生/筛选后的集合，不能二次添加前缀。 -->
                  <a href={item.href}>{item.label}</a>
                  <!-- eslint-enable svelte/no-navigation-without-resolve --></li>
              {/each}
              <li><a href={resolve('partners/admin/login')}>{m.nav_partner_admin()}</a></li>
              <li class='mt-1 px-3 py-2 text-xs text-base-content/80'>{m.layout_theme()}</li>
              <li class='px-3'><ThemeSelector currentTheme={currentTheme} onchange={handleThemeChange} showPreview={false} grouped /></li>
              <li class='mt-1 px-3 py-2 text-xs text-base-content/80'>{m.layout_language()}</li>
              <li class='px-3'><LanguageSwitch currentLanguage={currentLocale} onchange={handleLanguageChange} /></li>
            </ul>
          </div>
        </div>
      </div>
    </header>
  {/snippet}
  {@render children()}
  {#snippet footer()}
    <footer class='bg-neutral text-neutral-content'>
      <div class='footer md:footer-horizontal mx-auto w-full max-w-[120rem] p-10 md:justify-between gap-8'>
        <nav class='gap-2'>
          <h6 class='footer-title'>{m.footer_about()}</h6>
          <a href={resolve('about')} class='link link-hover'>{m.nav_about()}</a>
          <a href={resolve('news')} class='link link-hover'>{m.nav_news()}</a>
        </nav>
        <nav class='gap-2'>
          <h6 class='footer-title'>{m.footer_services()}</h6>
          <a href={resolve('services')} class='link link-hover'>{m.nav_services()}</a>
          <a href={resolve('partners')} class='link link-hover'>{m.nav_partner()}</a>
        </nav>
        <nav class='gap-2'>
          <h6 class='footer-title'>{m.footer_contact()}</h6>
          <a href={resolve('contact')} class='link link-hover'>{m.nav_contact()}</a>
          <a href={resolve('partners/admin/login')} class='link link-hover'>{m.nav_partner_admin()}</a>
        </nav>
      </div>
      <div class='footer footer-center border-t border-neutral-content/10 p-4 bg-neutral-focus text-neutral-content'>
        <p>{m.footer_copyright()} © {new Date().getFullYear()} {m.brand()}.</p>
      </div>
    </footer>
  {/snippet}
</PageLayout>
<ToastContainer />
