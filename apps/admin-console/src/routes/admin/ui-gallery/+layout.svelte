<!--
  UI Gallery Layout - 组件分类由后台二级菜单导航
-->
<script lang='ts'>
  import type { Snippet } from 'svelte'
  import * as m from '#lib/paraglide/messages.js'

  interface Props {
    children: Snippet
  }

  const { children }: Props = $props()
</script>

<svelte:head>
  <title>{m.gallery_title()} - {m.app_title()}</title>
</svelte:head>

<div class='space-y-6'>
  <PageHeader title={m.gallery_title()} description={m.gallery_desc()} />
  {@render children()}
</div>
