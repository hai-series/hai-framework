<script lang='ts'>
  import type { Snippet } from 'svelte'
  /**
   * 企业官网根布局
   */
  import { browser } from '$app/env'
  import { resolve } from '$app/paths'
  import { page } from '$app/state'
  import { LanguageSwitch, PageLayout, Popover, ThemeSelector, ui } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'
  import { getLocale, setLocale } from '#lib/paraglide/runtime.js'
  import '../app.css'

  interface Props {
    children: Snippet
  }

  const { children }: Props = $props()

  let menuOpen = $state(false)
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

{#snippet navigation()}
  {#each navItems as item (item.href)}
    <!-- eslint-disable svelte/no-navigation-without-resolve -- 导航地址已通过 resolve 生成。 -->
    <a
      href={item.href}
      aria-current={page.url.pathname === item.href
        ? 'page'
        : undefined}
      class='flex min-h-11 items-center rounded-lg px-3 text-sm text-base-content/80 hover:bg-base-200 aria-[current=page]:bg-primary/10 aria-[current=page]:font-semibold aria-[current=page]:text-base-content lg:rounded-none lg:border-b-2 lg:border-transparent lg:px-2 lg:aria-[current=page]:border-primary lg:aria-[current=page]:bg-transparent'
      onclick={() => menuOpen = false}
    >{item.label}</a>
    <!-- eslint-enable svelte/no-navigation-without-resolve -->
  {/each}
{/snippet}

<PageLayout mainClass='bg-base-100'>
  {#snippet header()}
    <header class='sticky top-0 z-50 border-b border-base-content/10 bg-base-100/95 backdrop-blur'>
      <div class='mx-auto flex min-h-16 w-full max-w-6xl items-center gap-1 px-4 sm:gap-3 sm:px-5'>
        <a href={resolve('/')} class='me-auto flex min-w-0 items-center gap-2 text-lg font-semibold tracking-tight'>
          <span class='icon-[tabler--layers-intersect] size-8 shrink-0 text-primary' aria-hidden='true'></span>
          <span class='wrap-anywhere'>{m.brand()}</span>
        </a>
        <nav class='hidden gap-1 lg:flex xl:gap-3'>{@render navigation()}</nav>
        <div class='flex shrink-0 items-center gap-1 sm:border-s sm:border-base-content/15 sm:ps-3'>
          <span class='sr-only'>{m.layout_theme()}</span>
          <ThemeSelector {currentTheme} onchange={handleThemeChange} compact grouped />
          <span class='sr-only'>{m.layout_language()}</span>
          <LanguageSwitch currentLanguage={currentLocale} onchange={handleLanguageChange} compact />
        </div>
        <a href={resolve('partners/admin/login')} class='btn btn-sm btn-outline hidden lg:inline-flex'>
          {m.nav_partner_admin()}
        </a>
        <Popover bind:open={menuOpen} nativeTrigger align='end' ariaLabel={m.layout_menu()} class='lg:hidden'
                 triggerClass='btn btn-ghost btn-square min-h-11 min-w-11' panelClass='w-64 max-h-[75dvh] overflow-y-auto p-2 lg:hidden'>
          {#snippet triggerContent()}
            <span class='sr-only'>{m.layout_menu()}</span>
            <span class='icon-[tabler--menu-2] size-5' aria-hidden='true'></span>
          {/snippet}
          <nav>{@render navigation()}</nav>
          <a class='btn btn-outline mt-2 w-full' href={resolve('partners/admin/login')} onclick={() => menuOpen = false}>{m.nav_partner_admin()}</a>
        </Popover>
      </div>
    </header>
  {/snippet}
  {@render children()}
  {#snippet footer()}
    <footer class='bg-neutral text-neutral-content'>
      <div class='footer md:footer-horizontal mx-auto w-full max-w-6xl px-5 py-10 md:justify-between gap-8'>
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
