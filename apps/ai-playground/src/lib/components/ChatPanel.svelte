<script lang='ts'>
  // LLM 对话面板：发送对话、按需注入记忆，并在展示回复后后台提取记忆（避免二次 LLM 调用阻塞回复）
  import type { LabMessage } from '#lib/ai-lab-types.js'
  import { Button, Card, ToggleInput, ui } from '@h-ai/ui'

  import ApiGuide from '#lib/components/ApiGuide.svelte'
  import * as m from '#lib/paraglide/messages.js'
  import { rememberExchange, sendChat } from '#lib/services/ai-lab.js'

  interface Props {
    profileId: string
    onmemorychange: () => void
  }

  const { profileId, onmemorychange }: Props = $props()
  const sessionId = crypto.randomUUID()
  let messages = $state<LabMessage[]>([
    {
      role: 'assistant',
      content: m.chat_welcome(),
    },
  ])
  let prompt = $state('')
  let useMemory = $state(true)
  let busy = $state(false)
  let error = $state('')
  let remembering = $state(false)
  let chatAbortController: AbortController | undefined
  let memoryAbortController: AbortController | undefined

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    const content = prompt.trim()
    if (!content || busy)
      return

    memoryAbortController?.abort()
    memoryAbortController = undefined
    remembering = false

    const nextMessages = [
      ...messages,
      { role: 'user' as const, content },
    ]
    messages = nextMessages
    prompt = ''
    busy = true
    error = ''
    chatAbortController = new AbortController()
    let replyAdded = false
    try {
      const result = await sendChat({
        profileId,
        sessionId,
        messages: nextMessages.slice(1).slice(-20),
        useMemory,
      }, (reply) => {
        if (replyAdded) {
          messages = messages.map((message, index) => index === messages.length - 1
            ? { role: 'assistant', content: reply }
            : message)
        }
        else {
          messages = [
            ...messages,
            { role: 'assistant', content: reply },
          ]
          replyAdded = true
        }
      }, chatAbortController.signal)
      if (!replyAdded) {
        messages = [
          ...messages,
          {
            role: 'assistant',
            content: m.chat_empty_reply(),
          },
        ]
        replyAdded = true
      }
      // 记忆提取与对话解耦：回复已展示，后台异步提取，不阻塞 UI
      if (useMemory && result.reply)
        void remember(content, result.reply)
    }
    catch (cause) {
      if (cause instanceof DOMException && cause.name === 'AbortError')
        return
      const detail = ui.errorMessage(cause, m.error_unknown())
      error = m.error_request({ detail })
    }
    finally {
      chatAbortController = undefined
      busy = false
    }
  }

  // 后台提取本轮记忆；失败仅静默忽略，不打断对话
  async function remember(userMessage: string, assistantMessage: string) {
    const controller = new AbortController()
    memoryAbortController?.abort()
    memoryAbortController = controller
    remembering = true
    try {
      const result = await rememberExchange({ profileId, userMessage, assistantMessage }, controller.signal).catch(() => undefined)
      if (!result || memoryAbortController !== controller)
        return
      if (result.remembered > 0) {
        ui.toast.success(m.chat_remembered({ count: result.remembered }))
        onmemorychange()
      }
    }
    finally {
      if (memoryAbortController === controller) {
        memoryAbortController = undefined
        remembering = false
      }
    }
  }

  function resetConversation() {
    chatAbortController?.abort()
    memoryAbortController?.abort()
    memoryAbortController = undefined
    messages = [
      {
        role: 'assistant',
        content: m.chat_welcome(),
      },
    ]
    remembering = false
    error = ''
  }

  $effect(() => () => {
    chatAbortController?.abort()
    memoryAbortController?.abort()
  })
  ui.useToastFeedback(() => error)
</script>

<Card class='min-w-0 border border-base-content/10 bg-base-100' padding='none'>
  <div class='flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-base-content/10 p-4 sm:px-6'>
    <div>
      <h2 class='flex items-center gap-2 text-lg font-semibold'>
        <span class='icon-[tabler--messages] size-5 text-primary'></span>
        {m.chat_title()}
      </h2>
      <p class='mt-1 text-sm leading-relaxed text-base-content/80'>{m.chat_description()}</p>
    </div>
    <div class='flex flex-wrap items-center justify-between gap-x-3 gap-y-1 max-sm:w-full'>
      <label class='flex min-h-11 cursor-pointer items-center gap-2 text-sm'>
        <ToggleInput bind:checked={useMemory} class='toggle toggle-primary toggle-sm' />
        <span>{m.chat_memory_toggle()}</span>
      </label>
      <Button size='sm' class='min-h-11' variant='ghost' onclick={resetConversation}>{m.chat_reset()}</Button>
    </div>
  </div>

  <div class='min-h-36 min-w-0 flex-1 space-y-4 overflow-y-auto p-4 sm:min-h-48 sm:p-6' data-testid='chat-messages' aria-live='polite'>
    {#each messages as message, index (`${message.role}-${index}`)}
      <div class={[
        'flex',
        { 'justify-end': message.role === 'user' },
      ]}>
        <div
          class={[
            'min-w-0 max-w-[min(88%,48rem)] rounded-box px-4 py-3 text-sm leading-6 wrap-anywhere whitespace-pre-wrap',
            { 'bg-primary': message.role === 'user', 'text-primary-content': message.role === 'user', 'bg-base-200': message.role === 'assistant' },
          ]}
          data-role={message.role}
        >
          {message.content}
        </div>
      </div>
    {/each}
    {#if busy}
      <div class='flex items-center gap-2 text-sm text-base-content/80' data-testid='chat-loading'>
        <span class='loading loading-dots loading-sm text-primary'></span>
        {m.chat_thinking()}
      </div>
    {/if}
  </div>

  <form class='border-t border-base-content/10 px-4 pt-4 sm:px-6' onsubmit={submit}>
    {#if remembering}
      <div class='mb-2 flex items-center gap-2 text-sm text-base-content/80'>
        <span class='loading loading-dots loading-xs'></span>
        {m.chat_remembering()}
      </div>
    {/if}
    <div class='grid min-w-0 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_auto]'>
      <textarea
        class='textarea min-h-24 w-full min-w-0 resize-none border-base-content/45 bg-base-100 leading-relaxed'
        bind:value={prompt}
        placeholder={m.chat_placeholder()}
        maxlength='4000'
        aria-label={m.chat_input_label()}
      ></textarea>
      <Button type='submit' variant='primary' class='min-h-11' disabled={busy || !prompt.trim()} data-testid='chat-send'>
        <span class='icon-[tabler--send] size-4'></span>
        {m.chat_send()}
      </Button>
    </div>
  </form>
  <div class='px-4 pb-4 sm:px-6 sm:pb-6'><ApiGuide id='chat-panel' /></div>
</Card>
