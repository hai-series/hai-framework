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

<section class='mx-auto grid max-w-6xl gap-8 px-5 py-9 md:grid-cols-[3fr_2fr] md:items-center md:gap-16 md:py-16'>
  <div>
    <h1 class='text-3xl font-semibold tracking-tight text-balance sm:text-5xl sm:leading-tight'>{m.home_title()}</h1>
    <p class='mt-4 max-w-xl leading-7 text-base-content/85'>{m.home_subtitle()}</p>
    <div class='mt-6 flex flex-wrap gap-3'>
      <a class='btn btn-primary' href={resolve('partners')}>{m.home_partner_cta()}</a>
      <a class='btn btn-outline' href={resolve('services')}>{m.home_service_cta()}</a>
    </div>
  </div>
  <div class='border-s-2 border-primary ps-5 sm:ps-8'>
    <h2 class='text-xl font-semibold'>{m.partner_process_title()}</h2>
    <ol class='mt-3 list-inside list-decimal space-y-2 text-base-content/85 marker:font-medium'>
      <li>{m.partner_process_step_1()}</li>
      <li>{m.partner_process_step_2()}</li>
      <li>{m.partner_process_step_3()}</li>
      <li>{m.partner_process_step_4()}</li>
    </ol>
    <p class='mt-4 text-sm font-medium'>{m.partner_form_intro()}</p>
  </div>
</section>

<section class='mx-auto max-w-6xl px-5 pb-8'>
  <h2 class='mb-5 text-2xl font-semibold'>{m.services_page_title()}</h2>
  <div class='grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-4'>
    {#each services as service (service[0])}
      <div class='border-t border-base-300 pt-4'>
        <h3 class='font-semibold'>{service[0]}</h3>
        <ul class='mt-2 space-y-1 text-sm leading-6 text-base-content/85'>
          {#each service.slice(1) as step (step)}<li>{step}</li>{/each}
        </ul>
      </div>
    {/each}
  </div>
</section>

<!-- AI 智能助手 -->
<section class='py-20 px-4 lg:px-8'>
  <div class='max-w-3xl mx-auto'>
    <div class='text-center mb-8'>
      <h2 class='text-3xl font-bold tracking-tight text-base-content'>{m.home_ai_title()}</h2>
      <p class='text-base-content/80 mt-2'>{m.home_ai_subtitle()}</p>
    </div>

    <Card shadow='md' padding='lg'>
      <!-- 聊天消息区域 -->
      <div class='min-h-50 max-h-75 overflow-y-auto space-y-3 mb-4'>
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
      <form class='flex gap-2' onsubmit={handleChat}>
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
<section class='py-20 px-4 bg-base-200/50'>
  <div class='max-w-3xl mx-auto text-center'>
    <h2 class='text-3xl font-bold tracking-tight text-base-content mb-4'>{m.home_cta_title()}</h2>
    <p class='text-base-content/80 mb-8'>{m.home_cta_subtitle()}</p>
    <a class='btn btn-primary' href={resolve('contact')}>{m.home_cta_button()}</a>
  </div>
</section>
