<script lang='ts'>
  import type { PageProps } from './$types'
  import { afterNavigate, goto } from '$app/navigation'
  import { resolve } from '$app/paths'
  import DocumentPage from '#lib/components/DocumentPage.svelte'
  import * as m from '#lib/paraglide/messages.js'

  const { data }: PageProps = $props()
  // GitHub Pages 没有服务端重定向。客户端接手后再迁移查询和片段，避免静态跳转丢掉书签。
  afterNavigate(() => {
    if (data.legacy !== undefined) {
      const href = resolve('/design/[...slug]', { slug: data.legacy })
      // eslint-disable-next-line svelte/no-navigation-without-resolve -- 已用 resolve 生成目标路径。
      void goto(`${href}${window.location.search}${window.location.hash}`, { replaceState: true })
    }
  })
</script>

{#if data.page}
  <DocumentPage data={data.page} navigation={data.navigation} />
{:else}
  <a href={resolve('/design/[...slug]', { slug: data.legacy })}>{m.site_design()} →</a>
{/if}
