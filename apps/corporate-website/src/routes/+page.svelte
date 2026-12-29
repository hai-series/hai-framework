<script lang='ts'>
  import { resolve } from '$app/paths'
  /**
   * 企业官网首页 — SEO 友好的着陆页
   */
  import { Button, Input, Spinner } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  interface ChatMessage {
    id: number
    role: 'user' | 'assistant'
    content: string
  }

  let nextChatMessageId = 0

  function createChatMessage(role: ChatMessage['role'], content: string): ChatMessage {
    nextChatMessageId += 1
    return {
      id: nextChatMessageId,
      role,
      content,
    }
  }

  let chatMessages = $state<ChatMessage[]>([
    createChatMessage('assistant', m.home_ai_greeting()),
  ])
  let chatInput = $state('')
  let chatLoading = $state(false)

  async function handleChat(e: Event) {
    e.preventDefault()
    const msg = chatInput.trim()
    if (!msg)
      return

    chatMessages = [
      ...chatMessages,
      createChatMessage('user', msg),
    ]
    chatInput = ''
    chatLoading = true

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: msg }),
      })
      const data = await res.json()
      const reply = data.data?.reply ?? m.home_ai_fallback()
      chatMessages = [
        ...chatMessages,
        createChatMessage('assistant', reply),
      ]
    }
    catch {
      chatMessages = [
        ...chatMessages,
        createChatMessage('assistant', m.home_ai_error()),
      ]
    }
    finally {
      chatLoading = false
    }
  }

  const services = $derived([
    [
      m.services_item_software_title(),
      m.services_item_software_point_1(),
      m.services_item_software_point_2(),
      m.services_item_software_point_3(),
    ],
    [
      m.services_item_cloud_title(),
      m.services_item_cloud_point_1(),
      m.services_item_cloud_point_2(),
      m.services_item_cloud_point_3(),
    ],
    [
      m.services_item_security_title(),
      m.services_item_security_point_1(),
      m.services_item_security_point_2(),
      m.services_item_security_point_3(),
    ],
    [
      m.services_item_data_title(),
      m.services_item_data_point_1(),
      m.services_item_data_point_2(),
      m.services_item_data_point_3(),
    ],
  ])
</script>

<svelte:head>
  <title>{m.brand()} - {m.home_title()}</title>
  <meta name='description' content={m.meta_description()} />
  <meta name='keywords' content={m.meta_keywords()} />
  <meta property='og:title' content={`${m.brand()} - ${m.home_title()}`} />
  <meta property='og:description' content={m.meta_description()} />
  <meta property='og:type' content='website' />
</svelte:head>

<section class='border-b border-base-content/10 bg-linear-to-br from-base-100 to-base-200'>
  <div class='mx-auto grid max-w-6xl gap-8 px-5 py-10 md:grid-cols-[1.3fr_1fr] md:items-center md:gap-12 lg:py-18'>
    <div>
      <h1 class='headline max-w-[10em] text-4xl font-semibold tracking-tight text-balance leading-tight sm:text-5xl lg:text-6xl'>{m.home_title()}</h1>
      <p class='mt-5 max-w-lg text-base leading-relaxed text-pretty text-base-content/80 sm:text-lg'>{m.home_subtitle()}</p>
      <div class='mt-7 flex flex-wrap gap-3'>
        <a class='btn btn-primary min-h-11' href={resolve('partners')}>{m.home_partner_cta()}<span class='icon-[tabler--arrow-right] size-4' aria-hidden='true'></span></a>
        <a class='btn btn-outline min-h-11' href={resolve('services')}>{m.home_service_cta()}</a>
      </div>
    </div>
    <div class='process relative isolate overflow-hidden rounded-box bg-neutral p-6 text-neutral-content sm:p-8'>
      <h2 class='text-lg font-semibold'>{m.partner_process_title()}</h2>
      <ol class='my-5 grid gap-3'>
        {#each [
          m.partner_process_step_1(),
          m.partner_process_step_2(),
          m.partner_process_step_3(),
          m.partner_process_step_4(),
        ] as step, i (step)}
          <li class='group flex items-center gap-4'>
            <span aria-hidden='true' class='relative grid size-8 shrink-0 place-items-center rounded-full border border-current/35 font-mono text-xs after:absolute after:top-full after:h-3.5 after:border-s after:border-current/35 group-last:after:hidden'>0{i + 1}</span>
            {step}
          </li>
        {/each}
      </ol>
      <p class='border-t border-current/20 pt-4 text-sm leading-relaxed text-neutral-content/85'>{m.partner_form_intro()}</p>
    </div>
  </div>
</section>

<section class='mx-auto max-w-6xl px-5 py-12 lg:py-16'>
  <h2 class='mb-5 text-2xl font-semibold'>{m.services_page_title()}</h2>
  <div class='grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-4'>
    {#each services as service, i (service[0])}
      <div class='border-t border-base-300 pt-4'>
        <span aria-hidden='true' class={['mb-3 size-6 hai-fg-primary', [
          'icon-[tabler--code]',
          'icon-[tabler--cloud]',
          'icon-[tabler--shield-lock]',
          'icon-[tabler--database]',
        ][i]]}></span>
        <h3 class='text-lg font-semibold'>{service[0]}</h3>
        <ul class='mt-2 space-y-1 text-sm leading-6 text-base-content/85'>
          {#each service.slice(1) as step (step)}<li>{step}</li>{/each}
        </ul>
      </div>
    {/each}
  </div>
</section>

<!-- AI 智能助手 -->
<section class='bg-base-200/60 px-5 py-12 lg:py-16'>
  <div class='max-w-3xl mx-auto'>
    <div class='text-center mb-8'>
      <h2 class='text-3xl font-bold tracking-tight text-base-content'>{m.home_ai_title()}</h2>
      <p class='text-base-content/80 mt-2'>{m.home_ai_subtitle()}</p>
    </div>

    <Card shadow='sm' padding='md'>
      <!-- 聊天消息区域 -->
      <div class='min-h-32 max-h-75 overflow-y-auto space-y-3 mb-4'>
        {#each chatMessages as msg (msg.id)}
          <div class="chat {msg.role === 'user'
            ? 'chat-end'
            : 'chat-start'}">
            <div class="chat-bubble {msg.role === 'user'
              ? 'chat-bubble-primary'
              : ''}">
              {msg.content}
            </div>
          </div>
        {/each}
        {#if chatLoading}
          <div class='chat chat-start'>
            <div class='chat-bubble'>
              <Spinner size='sm' />
            </div>
          </div>
        {/if}
      </div>

      <!-- 输入区域 -->
      <form class='flex items-center gap-2 [&>.fieldset]:min-w-0' onsubmit={handleChat}>
        <Input
          placeholder={m.home_ai_placeholder()}
          bind:value={chatInput}
          disabled={chatLoading}
        />
        <Button type='submit' variant='primary' disabled={chatLoading || !chatInput.trim()}>
          {m.home_ai_send()}
        </Button>
      </form>
    </Card>
  </div>
</section>

<!-- CTA 区域 -->
<section class='py-16 px-5'>
  <div class='max-w-3xl mx-auto text-center'>
    <h2 class='text-3xl font-bold tracking-tight text-base-content mb-4'>{m.home_cta_title()}</h2>
    <p class='text-base-content/80 mb-8'>{m.home_cta_subtitle()}</p>
    <a class='btn btn-primary' href={resolve('contact')}>{m.home_cta_button()}</a>
  </div>
</section>

<style>
  @media (width < 40rem) {
    .headline:lang(zh) {
      max-inline-size: 6em;
      text-wrap: wrap;
    }
  }
  .process {
    background-image: linear-gradient(115deg, transparent 28%, color-mix(in oklab, var(--color-primary) 36%, transparent));
  }
  .process::before {
    content: '';
    position: absolute;
    z-index: -1;
    inset: 0;
    background: radial-gradient(currentColor 1px, transparent 1.25px) 0 0 / 14px 14px;
    mask-image: linear-gradient(115deg, transparent 35%, black);
    opacity: 0.23;
  }
</style>
