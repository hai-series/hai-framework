<script lang='ts'>
  import { PageLayout, SplitPane } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'
  import coast from '/hai-coast.webp?url'

  const pages = [
    m.ui_overview(),
    m.ui_notes(),
    m.ui_members(),
  ]
  const topics = [
    m.ui_design(),
    m.ui_release(),
    m.ui_team(),
  ]
  const posts = [
    m.ui_design_text(),
    m.ui_release_text(),
    m.ui_team_text(),
  ]
  let page = $state(0)
  let article = $state(0)
</script>

<PageLayout class='min-h-0 bg-base-100'>
  {#snippet header()}
    <header class='flex flex-wrap items-center gap-1 p-4'>
      <b class='me-auto'>hai / studio</b>
      {#each pages as title, i (title)}
        <button class={[
          'btn btn-ghost btn-sm',
          { 'btn-active': page === i },
        ]} type='button' onclick={() => page = i}>{title}</button>
      {/each}
    </header>
  {/snippet}
  <div class='flex min-h-44 flex-col justify-center bg-cover bg-center p-8 text-slate-950' style:background-image={`linear-gradient(90deg,#d8edff,transparent),url(${coast})`}>
    <h2 class='text-3xl font-semibold'>{page
      ? pages[page]
      : m.ui_title()}</h2>
  </div>
  <SplitPane ratio={0.67} minFirst={260} minSecond={200} class='m-5'>
    {#snippet first()}
      <article class='space-y-3 p-4'>
        <h3 class='text-xl font-semibold'>{topics[article]}</h3>
        <p>{page === 2
          ? 'Yuki · Mina · Lin · Sam'
          : posts[article]}</p>
      </article>
    {/snippet}
    <aside class='flex flex-col p-3'>
      {#each topics as title, i (title)}
        <button type='button' class={[
          'btn btn-ghost btn-sm justify-start',
          { 'btn-active': article === i },
        ]} onclick={() => article = i}>{title}</button>
      {/each}
    </aside>
  </SplitPane>
  {#snippet footer()}<footer class='border-t border-base-300 p-4 text-sm opacity-70'>© hai / studio</footer>{/snippet}
</PageLayout>
