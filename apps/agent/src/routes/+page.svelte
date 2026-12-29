<script lang='ts'>

  import type { WorkspaceLeaveGuard } from '@h-ai/ui'
  import type { AcpElicitationResponse } from '@h-ai/ui/acp'
  import type { HomeView, TaskView } from '#lib/client.js'
  import type { AgentResource, AgentTask, AgentTurn, WorkspaceAction, WorkspaceEntry } from '#lib/workspace.js'
  import type { PageProps } from './$types'
  import { enhance } from '$app/forms'
  import { afterNavigate, beforeNavigate, goto } from '$app/navigation'
  import { resolve } from '$app/paths'
  import { core } from '@h-ai/core'
  import { Confirm, Drawer, LanguageSwitch, MarkdownRenderer, SplitPane, ThemeSelector, ui, WorkspaceLayout } from '@h-ai/ui'
  import { AcpCommandMenu, AcpConfigOptions, AcpDiff, AcpElicitation, AcpPermission, AcpPlan, AcpSessionList, AcpStopButton, AcpTerminal, AcpThought, AcpToolCard } from '@h-ai/ui/acp'

  import { onDestroy, onMount } from 'svelte'
  import { SvelteMap } from 'svelte/reactivity'
  import { AgentClientError, mergePageItems, observeTask, read, readResourcePage, readTaskPage, record, send, speak, transcribe, upload } from '#lib/client.js'
  import AgentWorkbench from '#lib/components/AgentWorkbench.svelte'
  import InlineChart from '#lib/components/InlineChart.svelte'
  import Library from '#lib/components/Library.svelte'
  import TaskSettings from '#lib/components/TaskSettings.svelte'
  import { responseMessages } from '#lib/genui.js'
  import * as m from '#lib/paraglide/messages.js'
  import { getLocale, setLocale } from '#lib/paraglide/runtime.js'
  import { acpActivity, toAcpConfig, toAcpElicitation } from '#lib/services/acp-interactions.js'
  import { workbench } from '#lib/services/workbench.js'
  import { decision } from '#lib/workspace.js'

  const { data, form }: PageProps = $props()
  ui.useToastFeedback(() => form?.error === 'logout-unconfirmed'
    ? core.error.formatMessage({
      message: m.logout_unconfirmed(),
      traceId: form.traceId,
    })
    : undefined)

  const themeIds = ['light', 'dark', 'liquid-glass']
  let currentTheme = $state('light')

  function changeTheme(theme: string) {
    currentTheme = theme
    ui.applyTheme(theme)
  }

  type Pane = 'workspace' | 'personal' | 'memory' | 'knowledge' | 'files' | 'permissions' | 'settings' | 'artifacts' | 'tools'
  const labels = {
    workspace: m.workspace,
    personal: m.personal,
    memory: m.memory,
    knowledge: m.knowledge,
    files: m.files,
    permissions: m.permissions,
    settings: m.settings,
    artifacts: m.artifacts,
    tools: m.tools_workbench,
  }
  const tabs = {
    activity: m.activity,
    sources: m.sources,
    artifacts: m.artifacts,
    changes: m.changes,
  }
  const modes: Record<string, () => string> = {
    auto: m.mode_auto,
    shared: m.mode_shared,
    user: m.mode_user,
    task: m.mode_task,
  }
  const reasons: Record<string, () => string> = {
    'explicit': m.plan_explicit,
    'user-policy': m.plan_user,
    'verified-shared': m.plan_shared,
    'isolated-default': m.plan_task,
  }
  const statuses: Record<string, () => string> = {
    submitting: m.confirming_submission,
    queued: m.queued,
    running: m.running,
    cancelling: m.cancelling,
    succeeded: m.succeeded,
    failed: m.failed,
    cancelled: m.cancelled,
    unknown: m.unknown,
  }
  const approvalOptions = $derived([
    {
      id: 'allow-once',
      label: m.allow_once(),
      kind: 'allow_once',
    },
    {
      id: 'allow-session',
      label: m.allow_session(),
      kind: 'allow_once',
    },
    {
      id: 'always-allow',
      label: m.always_allow(),
      kind: 'allow_always',
    },
    {
      id: 'deny',
      label: m.deny(),
      kind: 'reject_once',
    },
  ] as const)
  const live = new Set([
    'submitting',
    'queued',
    'running',
    'cancelling',
  ])
  let pane = $state<Pane>('workspace')
  let leaveWorkbench: WorkspaceLeaveGuard | undefined
  let allowNavigation = false
  let loggingOut = $state(false)
  let tab = $state<keyof typeof tabs>('activity')
  let home = $state<HomeView>()
  let task = $state<AgentTask>()
  let turns = $state<AgentTurn[]>([])
  let entries = $state<WorkspaceEntry[]>([])
  let streamedText = $state('')
  let attachments = $state<AgentResource[]>([])
  let knowledge = $state<AgentResource[]>([])
  let knowledgeCursor = $state<string>()
  let knowledgeLoading = $state(false)
  let knowledgeError = $state(false)
  let chosenKnowledge = $state<string[]>([])
  let chosenSkills = $state<string[]>([])
  let useMemory = $state(false)
  let audioStop = $state<(() => void)>()
  let speaking = $state(false)
  let recording = $state(false)
  let player: HTMLAudioElement | undefined
  let audioAbort: AbortController | undefined
  let audioURL: string | undefined
  let selection = $state('')
  let draft = $state('')
  let query = $state('')
  let titles = $state<AgentTask[]>([])
  let nextTaskCursor = $state<string>()
  let taskListLoading = $state(false)
  let taskListRequest: AbortController | undefined
  let errorText = $state('')
  let pending = $state(false)
  let rename = $state(false)
  let renameTitle = $state('')
  let desktopResults = $state(false)
  let showResults = $state(false)
  let showTasks = $state(false)
  let acknowledged = $state<string[]>([])
  const pendingReplies = new SvelteMap<string, string>()
  let stopping = $state<string>()
  let configuring = $state<string>()
  let archived = $state(false)
  let preview = $state<{ title: string, patch: string, files: string[], project: string, partial: boolean }>()
  let previewId = $state('')
  let artifactSelection = $state('')
  let publishResult = $state('')
  let confirmPublish = $state(false)
  let publishing = $state(false)
  let attachmentInput = $state<HTMLInputElement>()
  let audioInput = $state<HTMLInputElement>()
  let feed = $state<HTMLElement>()
  let messageInput = $state<HTMLTextAreaElement>()
  let observer: AbortController | undefined
  let cursor = 0
  let executionToken: string | undefined
  let offset = 0
  let receipt: string | undefined
  let generation: string | undefined
  let fragment = 0
  let stopWatch: (() => void) | undefined
  let retry: ReturnType<typeof setTimeout> | undefined
  let refreshVersion = 0
  const lastTurn = $derived(turns.at(-1))
  const liveMessages = $derived(responseMessages(lastTurn?.receipt ?? '', streamedText, entries.find(entry => entry.type === 'chart')))
  const running = $derived(!!lastTurn && live.has(lastTurn.status))
  const seen = $derived([
    ...turns.flatMap(turn => turn.eventSummary ?? []),
    ...entries,
  ])
  const artifacts = $derived([
    ...new SvelteMap(seen.filter(item => item.type === 'artifact' && item.id).map(item => [item.id, item])).values(),
  ])
  const sources = $derived([
    ...new SvelteMap(seen.filter(item => item.type === 'citation').map(item => [item.id, item])).values(),
  ])
  const activity = $derived(new Map(turns.map(turn => [
    turn.id,
    acpActivity(turn, turn.id === lastTurn?.id
      ? entries
      : []),
  ])))
  const tools = $derived([
    ...activity.values(),
  ].flatMap(turn => turn.tools))
  const hasResults = $derived(Boolean(tools.length || sources.length || artifacts.length || preview))
  const resolvedApprovals = $derived(new Set(entries.filter(item => item.type === 'approval-resolved').map(item => item.approvalId)))
  const approvals = $derived(running
    ? entries.filter(item => item.type === 'approval' && item.approvalId && !acknowledged.includes(item.approvalId) && !resolvedApprovals.has(item.approvalId))
    : [])
  const elicitationReplies = $derived(new Set(entries.filter(item => item.type === 'elicitation-resolved').map(item => item.id)))
  const elicitations = $derived(running
    ? entries.filter(item => item.type === 'elicitation' && item.id && !acknowledged.includes(item.id) && !elicitationReplies.has(item.id))
    : [])
  const sessionEvents = $derived([
    ...lastTurn?.eventSummary ?? [],
    ...entries,
  ])
  const commands = $derived(sessionEvents.findLast(item => item.type === 'commands')?.commands ?? [])
  const nativeOptions = $derived(toAcpConfig(sessionEvents.findLast(item => item.type === 'config')))
  const sessions = $derived(titles.map(item => ({ id: item.id, title: item.title || m.untitled() })))
  const agentName = $derived(home?.agents.find(agent => agent.id === task?.settings.agentId)?.name)
  const usage = $derived(seen.findLast(item => item.type === 'usage'))
  function problem(error: unknown) {
    if (error instanceof AgentClientError) {
      const localized: Record<string, () => string> = {
        'busy': m.busy,
        'archived': m.archived,
        'missing': m.not_found,
        'invalid': m.invalid,
        'file-type': m.file_type,
        'context-budget': m.budget,
        'backend-unavailable': m.backend_offline,
        'hai:ai:075': m.incompatible,
        'hai:ai:083': m.incompatible,
        'hai:ai:085': m.private_delivery_unavailable,
        'hai:ai:073': m.not_found,
      }
      errorText = localized[error.code]?.() ?? m.operation_failed()
      return
    }
    errorText = m.operation_failed()
  }

  async function bootstrap() {
    home = await read<HomeView>()
  }

  async function loadTaskHistory(search = query.trim(), showArchived = archived, cursor?: string) {
    taskListRequest?.abort()
    const request = new AbortController()
    taskListRequest = request
    taskListLoading = true
    try {
      const page = await readTaskPage(search, showArchived, cursor, request.signal)
      if (request.signal.aborted)
        return
      titles = cursor
        ? mergePageItems(titles, page.items)
        : page.items
      nextTaskCursor = page.nextCursor
    }
    catch (error) {
      if (!request.signal.aborted)
        problem(error)
    }
    finally {
      if (!request.signal.aborted)
        taskListLoading = false
    }
  }

  $effect(() => {
    const search = query.trim()
    const showArchived = archived
    if (!data.user)
      return
    titles = []
    nextTaskCursor = undefined
    taskListLoading = true
    const timer = setTimeout(() => {
      void loadTaskHistory(search, showArchived)
    }, search ? 250 : 0)
    return () => {
      clearTimeout(timer)
      taskListRequest?.abort()
    }
  })

  function registerLeaveGuard(guard: WorkspaceLeaveGuard | undefined) {
    leaveWorkbench = guard
  }

  async function navigatePane(next: Pane): Promise<boolean> {
    if (next !== pane && leaveWorkbench && !await leaveWorkbench())
      return false
    pane = next
    showTasks = false
    if (next !== 'workspace')
      showResults = false
    return true
  }

  function openResults(next = tab) {
    tab = next
    showResults = true
  }

  const logout: NonNullable<Parameters<typeof enhance>[1]> = async ({ cancel }) => {
    if (loggingOut) {
      cancel()
      return
    }
    loggingOut = true
    try {
      if (leaveWorkbench && !await leaveWorkbench()) {
        cancel()
        loggingOut = false
        return
      }
    }
    catch (error) {
      cancel()
      loggingOut = false
      problem(error)
      return
    }
    return async ({ result, update }) => {
      allowNavigation = result.type === 'redirect'
      try {
        await update({ reset: false, invalidateAll: result.type !== 'failure' })
      }
      finally {
        allowNavigation = false
        loggingOut = false
      }
    }
  }

  beforeNavigate((navigation) => {
    if (!leaveWorkbench || allowNavigation || navigation.willUnload)
      return
    navigation.cancel()
    const destination = navigation.to
    const delta = navigation.type === 'popstate'
      ? navigation.delta
      : undefined
    void leaveWorkbench().then(async (allowed) => {
      if (!allowed || !destination)
        return
      allowNavigation = true
      if (navigation.type === 'popstate' && delta) {
        window.history.go(delta)
      }
      else {
        // 目标是 SvelteKit 提供的含 base 绝对 URL，不能再次 resolve。
        // eslint-disable-next-line svelte/no-navigation-without-resolve
        await goto(destination.url).finally(() => {
          allowNavigation = false
        })
      }
    }).catch(problem)
  })
  afterNavigate(() => {
    allowNavigation = false
  })

  async function openTask(id: string, restoreActive = false) {
    if (!await navigatePane('workspace'))
      return
    observer?.abort()
    stopWatch?.()
    clearTimeout(retry)
    observer = new AbortController()
    if (selection !== id) {
      tab = 'activity'
      showResults = false
      draft = ''
      attachments = []
      chosenKnowledge = []
      chosenSkills = []
      useMemory = home?.preferences.memoryRead ?? false
      audioStop?.()
      audioStop = undefined
      recording = false
      stopSpeech()
    }
    selection = id
    task = undefined
    turns = []
    entries = []
    streamedText = ''
    acknowledged = []
    preview = undefined
    cursor = 0
    offset = 0
    receipt = undefined
    executionToken = undefined
    generation = undefined
    fragment = 0
    showTasks = false
    if (id) {
      sessionStorage.setItem('agent-active-task', id)
      await refresh(id, observer.signal, false, restoreActive)
    }
  }

  function applyTaskView(result: TaskView, latest: boolean, receiptAware = false) {
    const tail = result.turns.at(-1)
    const changedReceipt = tail?.receipt !== receipt || result.executionToken !== executionToken || result.cursorExpired
    const restart = changedReceipt && cursor > 0
    if (changedReceipt) {
      executionToken = result.executionToken
      receipt = tail?.receipt
      cursor = 0
      entries = []
      streamedText = ''
    }
    if (changedReceipt || generation !== result.generation) {
      generation = result.generation
      fragment = 0
      streamedText = ''
    }
    task = result.task
    turns = offset || latest
      ? [
        ...turns.filter(turn => !result.turns.some(current => current.id === turn.id)),
        ...result.turns,
      ]
      : result.turns
    if ((!restart || receiptAware) && receipt) {
      for (const item of result.events) {
        if (item.sequence <= cursor)
          continue
        cursor = item.sequence
        // 本地 memory 缓存模式的正文仍从 Runner 事件读取。
        if (item.data.type === 'text')
          streamedText += item.data.text ?? ''
        else
          entries.push(item.data)
      }
    }
    if (tail && live.has(tail.status))
      return true
    entries = []
    streamedText = ''
    return false
  }

  async function refresh(id: string, signal = observer?.signal, latest = false, restoreActive = false) {
    if (signal?.aborted || !id || id !== selection)
      return
    stopWatch?.()
    stopWatch = undefined
    clearTimeout(retry)
    const version = ++refreshVersion
    const active = () => !signal?.aborted && id === selection && version === refreshVersion
    try {
      const result = await read<TaskView>({
        task: id,
        after: String(cursor),
        ...(latest
          ? { latest: '1' }
          : {}),
      }, signal)
      if (!active())
        return
      if (restoreActive && result.task.archived) {
        selection = ''
        sessionStorage.removeItem('agent-active-task')
        return
      }
      if (latest && result.turns.at(-1)?.id !== turns.at(-1)?.id) {
        await refresh(id, signal)
        return
      }
      if (!applyTaskView(result, latest))
        return
      stopWatch = observeTask(id, {
        receipt,
        generation,
        executionToken,
        sequence: cursor,
        fragment,
      }, (update) => {
        if (!active())
          return
        if (update.turns.at(-1)?.id !== turns.at(-1)?.id) {
          void refresh(id, signal)
          return
        }
        if (!applyTaskView(update, true, true)) {
          stopWatch?.()
          stopWatch = undefined
        }
      }, (page) => {
        if (!active() || page.receipt !== receipt || page.generation !== generation)
          return
        if (page.reset) {
          fragment = 0
          streamedText = ''
        }
        for (const item of page.items) {
          if (item.sequence > fragment) {
            fragment = item.sequence
            streamedText += item.text
          }
        }
      }, () => {
        if (active())
          retry = setTimeout(() => { void refresh(id, signal, true) }, 1000)
      })
    }
    catch (error) {
      if (active()) {
        if (restoreActive && error instanceof AgentClientError && (error.status === 400 || error.status === 404)) {
          selection = ''
          sessionStorage.removeItem('agent-active-task')
          return
        }
        problem(error)
        if (!(error instanceof AgentClientError) || error.status >= 500)
          retry = setTimeout(() => { void refresh(id, signal, latest, restoreActive) }, 1400)
      }
    }
  }

  async function older() {
    if (!selection)
      return
    const next = await read<TaskView>({
      task: selection,
      offset: String(40 + offset),
    })
    if (next.turns.length) {
      offset += 40
      turns = [
        ...next.turns,
        ...turns,
      ]
    }
  }

  onMount(() => {
    // 与工作区的 Tailwind xl 布局断点一致，同一视口仅挂载一个结果面板。
    const layout = window.matchMedia('(min-width: 80rem)')
    const updateResultsLayout = () => {
      desktopResults = layout.matches
      showResults = false
    }
    updateResultsLayout()
    layout.addEventListener('change', updateResultsLayout)
    return () => layout.removeEventListener('change', updateResultsLayout)
  })

  onMount(() => {
    currentTheme = ui.getSavedTheme()
    if (!data.user)
      return
    void bootstrap().then(async () => {
      if (home?.workbench?.tools && workbench.tools.resume()) {
        pane = 'tools'
        return
      }
      const previous = sessionStorage.getItem('agent-active-task')
      if (previous)
        await openTask(previous, true)
    }).catch(problem)
  })

  onDestroy(() => {
    observer?.abort()
    stopWatch?.()
    clearTimeout(retry)
    audioStop?.()
    stopSpeech()
  })

  async function newTask() {
    if (!await navigatePane('workspace'))
      return
    errorText = ''
    try {
      const id = crypto.randomUUID()
      await send({ type: 'new', id })
      await Promise.all([
        openTask(id),
        loadTaskHistory(),
      ])
    }
    catch (error) { problem(error) }
  }

  async function submit(text = draft) {
    if (!text.trim() || !selection || pending || running)
      return
    const id = selection
    const turn = crypto.randomUUID()
    const signal = observer?.signal
    pending = true
    errorText = ''
    try {
      await send({
        type: 'send',
        task: id,
        turn,
        text: text.trim(),
        files: attachments.map(file => file.id),
        knowledge: chosenKnowledge,
        skills: chosenSkills,
        memory: useMemory,
      })
      if (signal?.aborted)
        return
      draft = ''
      await refresh(id, signal)
      await Promise.all([
        bootstrap(),
        loadTaskHistory(),
      ])
      requestAnimationFrame(() => feed?.scrollTo({ top: feed?.scrollHeight }))
    }
    catch (error) {
      if (!signal?.aborted) {
        await refresh(id, signal)
        if (!signal?.aborted && selection === id) {
          const saved = turns.find(item => item.id === turn)
          if (saved && saved.status !== 'failed')
            draft = ''
          else
            problem(error)
        }
      }
    }
    finally { pending = false }
  }

  async function change(action: WorkspaceAction) {
    errorText = ''
    try {
      await send(action)
      await refresh(selection)
      await Promise.all([
        bootstrap(),
        loadTaskHistory(),
      ])
    }
    catch (error) { problem(error) }
  }

  async function showKnowledge(cursor?: string) {
    if (knowledgeLoading)
      return
    knowledgeLoading = true
    knowledgeError = false
    try {
      const page = await readResourcePage('knowledge', cursor)
      knowledge = (cursor
        ? mergePageItems(knowledge, page.items)
        : page.items)
        .filter(item => item.knowledgeState === 'ready')
      knowledgeCursor = page.nextCursor
    }
    catch (error) {
      knowledgeError = true
      problem(error)
    }
    finally { knowledgeLoading = false }
  }

  async function attach(event: Event) {
    if (!(event.currentTarget instanceof HTMLInputElement))
      return
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!file)
      return
    const signal = observer?.signal
    try {
      const uploaded = await upload(file)
      if (!signal?.aborted)
        attachments = [...attachments, uploaded].slice(0, 8)
    }
    catch (error) {
      if (!signal?.aborted)
        problem(error)
    }
  }

  async function addSpeech(blob: Blob, signal = observer?.signal) {
    try {
      const result = await transcribe(blob)
      if (signal?.aborted)
        return
      draft = draft
        ? `${draft} ${result.text}`
        : result.text
    }
    catch (error) {
      if (!signal?.aborted)
        problem(error)
    }
  }

  async function voiceInput(event: Event) {
    if (!(event.currentTarget instanceof HTMLInputElement))
      return
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (file)
      await addSpeech(file)
  }

  async function voiceRecord() {
    if (audioStop) {
      audioStop()
      return
    }
    const signal = observer?.signal
    try {
      const stop = await record((audio) => {
        if (signal?.aborted)
          return
        audioStop = undefined
        recording = false
        void addSpeech(audio, signal)
      })
      if (signal?.aborted) {
        stop()
        return
      }
      audioStop = stop
      recording = true
    }
    catch (error) {
      if (!signal?.aborted)
        problem(error)
    }
  }

  function stopSpeech() {
    audioAbort?.abort()
    player?.pause()
    player = undefined
    if (audioURL)
      URL.revokeObjectURL(audioURL)
    audioURL = undefined
    speaking = false
  }

  async function readAnswer(text: string) {
    stopSpeech()
    try {
      const request = new AbortController()
      audioAbort = request
      speaking = true
      const result = await speak(text.slice(0, 5000), home?.preferences.voice ?? '', request.signal)
      if (request.signal.aborted)
        return
      audioURL = URL.createObjectURL(result)
      player = new Audio(audioURL)
      player.onended = stopSpeech
      await player.play()
    }
    catch (error) {
      if (audioAbort?.signal.aborted)
        return
      stopSpeech()
      problem(error)
    }
  }

  async function reply(id: string, choice: string, action: WorkspaceAction) {
    if (pendingReplies.has(id))
      return
    const signal = observer?.signal
    pendingReplies.set(id, choice)
    try {
      await send(action)
      if (!signal?.aborted)
        acknowledged = [...acknowledged, id]
    }
    catch (error) {
      if (!signal?.aborted)
        problem(error)
    }
    finally {
      pendingReplies.delete(id)
    }
  }

  function allow(id: string, option: string) {
    const parsed = decision.safeParse(option)
    if (parsed.success)
      return reply(id, parsed.data, { type: 'approval', id, decision: parsed.data })
  }

  function respond(id: string, response: AcpElicitationResponse) {
    return reply(id, response.action, { type: 'acp-elicitation', id, response })
  }

  async function stopTurn(turnId: string) {
    if (stopping === turnId)
      return
    stopping = turnId
    try {
      await change({ type: 'cancel', id: turnId })
    }
    finally {
      if (stopping === turnId)
        stopping = undefined
    }
  }

  async function configure(id: string, value: string | boolean) {
    if (!task || !lastTurn || configuring)
      return
    const taskId = task.id
    const signal = observer?.signal
    configuring = id
    try {
      await send({
        type: 'acp-config',
        task: taskId,
        id,
        value,
      })
      await refresh(taskId, signal)
    }
    catch (error) {
      if (!signal?.aborted)
        problem(error)
    }
    finally {
      configuring = undefined
    }
  }

  async function inspect(id: string) {
    try {
      preview = await read({ preview: id })
      previewId = id
      publishResult = ''
      openResults('changes')
    }
    catch (error) { problem(error) }
  }

  async function publish() {
    if (!previewId)
      return
    publishing = true
    try {
      const result = await send<{ branch: string }>({ type: 'publish', id: previewId })
      publishResult = `${m.published()} · ${result.branch}`
    }
    catch (error) { problem(error) }
    finally { publishing = false }
  }
</script>

<svelte:head><title>{m.app_name()}</title></svelte:head>

{#snippet logoutFailure()}
  {#if form?.error === 'logout-unconfirmed'}
    <div class='mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-error/30 bg-error/5 p-3 text-sm text-error'>
      <noscript><p role='alert'>{m.logout_unconfirmed()}</p></noscript>
      <form method='POST' action='?/logout' use:enhance={logout}>
        <button class='btn btn-outline btn-error btn-sm' disabled={loggingOut}>{m.logout_retry()}</button>
      </form>
    </div>
  {/if}
{/snippet}

{#if !data.user}
  <main class='agent-login grid min-h-dvh grid-cols-1 place-items-center px-4 py-6 sm:p-8'>
    <section class='agent-shadow grid w-full min-w-0 max-w-md grid-cols-1 overflow-hidden rounded-box border agent-divider bg-base-100 md:max-w-4xl md:grid-cols-2'>
      <header class='agent-login-brand flex min-w-0 flex-col justify-between gap-5 p-6 sm:p-8 md:p-10'>
        <div class='flex items-center gap-3'>
          <span class='inline-grid size-10 place-items-center rounded-field bg-primary-content text-primary' aria-hidden='true'><span class='icon-[tabler--terminal-2] size-6'></span></span>
          <h1 class='text-2xl font-semibold tracking-tight'>{m.app_name()}</h1>
        </div>
        <!-- 以任务分支、终端和输出文档表现工作台的用途。 -->
        <svg viewBox='0 0 340 178' aria-hidden='true' class='hidden w-full md:block' fill='none' stroke='currentColor' stroke-width='2' stroke-linejoin='round' stroke-linecap='round'>
          <path d='M12 88h53c28 0 16-49 49-49h36m-85 49c28 0 16 49 49 49h36m-70-49h180c28 0 16-49 49-49h21m-70 49c28 0 16 49 49 49h21' opacity='.45' />
          <path d='M158 39h80c28 0 16 49 49 49h43M158 137h80c28 0 16-49 49-49h43' opacity='.4' stroke-dasharray='3 6' />
          <g fill='var(--color-primary)'>
            <circle cx='45' cy='88' r='6' />
            <circle cx='128' cy='39' r='6' />
            <circle cx='128' cy='137' r='6' />
            <circle cx='307' cy='88' r='6' />
            <rect x='155' y='26' width='73' height='26' rx='7' />
            <rect x='155' y='124' width='73' height='26' rx='7' />
          </g>
          <path d='M168 39h26m8 0h13m-47 98h9m8 0h30' opacity='.85' />
          <rect x='101' y='64' width='97' height='48' rx='10' fill='currentColor' stroke='none' />
          <path d='m117 78 11 10-11 10m18 0h15' stroke='var(--color-primary)' stroke-width='3' />
          <path d='M226 83h22m-22 9h13' />
        </svg>
        <p class='text-sm leading-relaxed text-balance md:text-base'>{m.compose_hint()}</p>
      </header>
      <div class='min-w-0 self-center p-6 sm:p-8 md:px-10 md:py-12'>
        <h2 class='mb-5 text-xl font-semibold tracking-tight sm:text-2xl'>{m.login()}</h2>
        {@render logoutFailure()}
        <form method='POST' action='?/login' class='grid gap-4'>
          <label class='grid gap-1.5 text-sm font-medium'>{m.username()}<input name='username' class='input min-h-11 w-full min-w-0 border-base-content/45' autocomplete='username' required minlength='3' maxlength='100' /></label>
          <label class='grid gap-1.5 text-sm font-medium'>{m.password()}<input type='password' name='password' class='input min-h-11 w-full min-w-0 border-base-content/45' autocomplete='current-password' required maxlength='128' /></label>
          {#if form?.error === 'credentials'}
            <p role='alert' class='flex gap-2 text-sm hai-fg-error'>
              <span class='icon-[tabler--alert-circle] mt-0.5 size-4 shrink-0' aria-hidden='true'></span>{m.credentials()}
            </p>
          {/if}
          <button class='btn btn-primary mt-2 min-h-11 w-full' name='operation' value='login'>{m.login()}<span class='icon-[tabler--arrow-right] size-4' aria-hidden='true'></span></button>
          {#if data.registration}<button class='btn btn-outline min-h-11 w-full border-base-content/30' name='operation' value='signup'>{m.signup()}</button>{/if}
        </form>
      </div>
    </section>
  </main>
{:else}
  <div class='agent-shell relative flex min-h-dvh flex-col overflow-hidden lg:h-dvh lg:flex-row'>
    <!-- 留出内层编辑区、分隔条和结果栏的最小宽度。 -->
    <SplitPane class='flex-1' width={232} minFirst={188} minSecond={652} breakpoint={1024} compact='inline'>
      {#snippet first()}
        <aside aria-label={m.task_history()} class="agent-rail agent-divider w-full shrink-0 flex-col border-b lg:flex-1 lg:border-r lg:border-b-0 {showTasks ? 'flex' : 'hidden lg:flex'}">
          <div class='flex items-center gap-2.5 px-4 py-4'>
            <span class='agent-mark' aria-hidden='true'><span class='icon-[tabler--terminal-2] text-lg'></span></span>
            <span class='text-base font-semibold tracking-tight'>{m.app_name()}</span>
          </div>
          <div class='px-3 pb-3'>
            {#if task || pane !== 'workspace'}<button class='agent-new-task btn btn-sm w-full justify-start' disabled={!home} onclick={newTask}><span class='icon-[tabler--plus] agent-icon' aria-hidden='true'></span>{m.new_task()}</button>{/if}
          </div>
          <nav class='grid gap-1 px-3 pb-4 text-sm' aria-label={m.workspace()}>
            {#each [
              { id: 'workspace', icon: 'icon-[tabler--layout-sidebar]' },
              ...(home?.workbench?.tools
                ? [
                  { id: 'tools', icon: 'icon-[tabler--tools]' },
                ]
                : []),
              ...(home?.workbench?.artifacts
                ? [
                  { id: 'artifacts', icon: 'icon-[tabler--files]' },
                ]
                : []),
              { id: 'knowledge', icon: 'icon-[tabler--books]' },
              { id: 'memory', icon: 'icon-[tabler--brain]' },
              { id: 'files', icon: 'icon-[tabler--paperclip]' },
              { id: 'personal', icon: 'icon-[tabler--adjustments]' },
              { id: 'permissions', icon: 'icon-[tabler--shield-check]' },
            ] as item (item.id)}
              <button class:btn-active={pane === item.id} class='btn btn-ghost btn-sm min-h-10 justify-start pointer-coarse:min-h-11' disabled={!home} onclick={() => {
                void navigatePane(item.id as Pane)
              }}><span class={`${item.icon} agent-icon`}></span>{labels[item.id as keyof typeof labels]()}</button>
            {/each}
          </nav>
          <div class='flex min-h-0 flex-1 flex-col border-t agent-divider px-3 py-3'>
            <div class='mb-2 flex items-center justify-between'>
              <h2 class='agent-muted text-xs font-semibold uppercase tracking-wide'>{archived
                ? m.archived()
                : m.task_history()}</h2>
              <button class='btn btn-square btn-ghost btn-xs' title={m.archived()} aria-label={m.archived()} aria-pressed={archived} onclick={() => { archived = !archived }}><span class='icon-[tabler--archive] agent-icon'></span></button>
            </div>
            <input class='input input-sm w-full' aria-label={m.search_tasks()} placeholder={m.search_tasks()} maxlength='400' bind:value={query} />
            <div class='mt-2 grid content-start gap-0.5 overflow-auto' aria-busy={taskListLoading}>
              <AcpSessionList {sessions} currentId={selection} onselect={openTask}
                              onloadmore={nextTaskCursor
                                ? () => loadTaskHistory(query.trim(), archived, nextTaskCursor)
                                : undefined}
                              loading={taskListLoading} />
            </div>
          </div>
          <form method='POST' action='?/logout' use:enhance={logout} class='flex items-center justify-between border-t agent-divider px-3 py-3'>
            <span class='truncate text-sm font-medium'>{data.user?.name}</span>
            <button class='btn btn-ghost btn-square btn-sm' title={m.logout()} aria-label={m.logout()} disabled={loggingOut}><span class='icon-[tabler--logout] agent-icon'></span></button>
          </form>
        </aside>
      {/snippet}
      <SplitPane class='flex-1' ratio={tab === 'changes' && preview
        ? 0.54
        : 0.66} minFirst={360} minSecond={280} breakpoint={0}
                 children={pane === 'workspace' && desktopResults && (hasResults || showResults)
                   ? results
                   : undefined}>
        {#snippet first()}
          <WorkspaceLayout class='min-h-dvh lg:min-h-0' title={pane === 'workspace'
            ? task?.title || m.workspace()
            : labels[pane]()}>
            {#snippet leading()}<button class='btn btn-square btn-ghost btn-sm lg:hidden' onclick={() => { showTasks = !showTasks }} aria-label={m.show_tasks()}><span class='icon-[tabler--menu-2] agent-icon'></span></button>{/snippet}
            {#snippet actions()}
              {#if task && pane === 'workspace'}
                <button class='btn btn-ghost btn-sm' onclick={() => navigatePane('settings')} title={m.settings()} aria-label={m.settings()}><span class='icon-[tabler--settings] agent-icon'></span><span class='hidden sm:inline'>{m.settings()}</span></button>
                <div class='dropdown dropdown-end'>
                  <button class='btn btn-ghost btn-square btn-sm' title={m.task_history()} aria-label={m.task_history()}><span class='icon-[tabler--dots] agent-icon'></span></button>
                  <ul class='dropdown-content menu z-30 mt-2 w-36 rounded-box border agent-divider bg-base-100 p-1 shadow-lg'>
                    <li><button onclick={() => {
                      renameTitle = task?.title ?? ''
                      rename = true
                    }}>{m.rename()}</button></li>
                    <li><button onclick={() => task && change({ type: 'archive', id: task.id, archived: !task.archived })}>{task.archived
                      ? m.restore()
                      : m.archive()}</button></li>
                  </ul>
                </div>
              {/if}
              <LanguageSwitch currentLanguage={getLocale()} onchange={(value) => { void setLocale(value as ReturnType<typeof getLocale>) }} compact />
              <ThemeSelector {currentTheme} {themeIds} onchange={changeTheme} compact grouped={false} />
              {#if pane === 'workspace' && task && (!desktopResults || (!hasResults && !showResults))}
                <button type='button' class='btn btn-square btn-ghost btn-sm' onclick={() => openResults()}
                        aria-label={m.show_results()} aria-haspopup={desktopResults
                          ? undefined
                          : 'dialog'} aria-expanded={showResults}><span class='icon-[tabler--layout-sidebar-right] agent-icon'></span></button>
              {/if}
            {/snippet}
            {@render logoutFailure()}
            {#if errorText}
              <div role='alert' class='mx-auto mb-2 flex w-full max-w-4xl items-center gap-2 rounded-lg border border-error/30 bg-error/5 p-2 text-sm text-error'>
                <span class='flex-1'>{errorText}</span><button class='btn btn-ghost btn-xs' onclick={() => { errorText = '' }}>{m.close()}</button>
              </div>
            {/if}
            {#if !home}
              <div class='grid flex-1 place-items-center agent-muted'>{m.loading()}</div>
            {:else if pane === 'settings' && task}
              <TaskSettings {task} {home} onerror={problem} onclose={() => navigatePane('workspace')} onsave={() => {
                void navigatePane('workspace')
                void refresh(selection)
              }} />
            {:else if (pane === 'artifacts' || pane === 'tools') && home.workbench?.[pane]}
              <AgentWorkbench {pane} selectedId={artifactSelection || undefined} onerror={problem} onleaveguard={registerLeaveGuard} onopen={async (id) => {
                if (await navigatePane('artifacts'))
                  artifactSelection = id
              }} />
            {:else if pane !== 'workspace' && pane !== 'settings' && pane !== 'artifacts' && pane !== 'tools'}
              {#key pane}
                <Library {pane} {home} onerror={problem} onpreferences={(prefs) => {
                  if (home)
                    home.preferences = prefs
                }} />
              {/key}
            {:else}
              <div class='flex min-h-0 min-w-0 flex-1 flex-col'>
                <div class='mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 overflow-auto px-2 pt-1 pb-5 sm:px-5' bind:this={feed}>
                  {#if !turns.length}
                    <div class='mx-auto my-auto max-w-xl pb-6 pt-8 text-center'>
                      <span class='agent-mark mx-auto mb-4' aria-hidden='true'><span class='icon-[tabler--terminal-2] text-lg'></span></span>
                      <h2 class='text-2xl font-semibold tracking-tight sm:text-3xl'>{m.compose_title()}</h2>
                      <p class='agent-muted mt-2 text-sm leading-relaxed text-pretty'>{m.compose_hint()}</p>
                      {#if !task}<button class='btn btn-primary mt-5' disabled={!home} onclick={newTask}>{m.new_task()}</button>{/if}
                    </div>
                  {:else}
                    {#if turns.length >= 40}<button class='btn btn-ghost btn-xs self-center' onclick={() => { void older().catch(problem) }}>{m.older()}</button>{/if}
                    {#each turns as turn (turn.id)}
                      {@const messages = turn.responseMessages ?? (turn.id === lastTurn?.id
                        ? liveMessages
                        : [])}
                      <article class='grid min-w-0 gap-3.5'>
                        <div class='agent-user-message max-w-[88%] justify-self-end rounded-2xl px-4 py-2.5 text-sm wrap-anywhere whitespace-pre-wrap'>{turn.text}</div>
                        {#each activity.get(turn.id)?.thoughts ?? [] as [id, content] (id)}
                          <div class='agent-acp-thought agent-acp-disclosure min-w-0'><AcpThought {content} /></div>
                        {/each}
                        {#each activity.get(turn.id)?.decisions ?? [] as decision (decision.id)}
                          <AcpPermission status={decision.status} resolvedSummary={decision.summary} />
                        {/each}
                        {#each activity.get(turn.id)?.plans ?? [] as [id, plan] (id)}
                          <div class='agent-acp-plan min-w-0'><AcpPlan entries={plan.entries} markdown={plan.markdown} /></div>
                        {/each}
                        {#if messages.length || turn.output?.text}
                          <div class='agent-answer grid min-w-0 gap-3 text-sm leading-relaxed'>
                            {#each messages as message (message.id)}
                              {#if message.role === 'assistant'}
                                <MarkdownRenderer content={message.content} remoteImages={false} />
                              {:else}
                                <InlineChart content={message.content} />
                              {/if}
                            {:else}
                              {#if turn.output?.text}<MarkdownRenderer content={turn.output.text} remoteImages={false} />{/if}
                            {/each}
                            {#if turn.output?.json}<pre class='overflow-auto rounded-lg border agent-divider p-3'>{JSON.stringify(turn.output.json, null, 2)}</pre>{/if}
                            {#if home.speech.tts && turn.output?.text}
                              <button class='btn btn-ghost btn-xs mt-2' onclick={() => speaking
                                ? stopSpeech()
                                : readAnswer(turn.output?.text ?? '')}><span class='icon-[tabler--volume] agent-icon'></span>{speaking
                                ? m.stop_audio()
                                : m.speak()}</button>
                            {/if}
                          </div>
                        {/if}
                        <div class='agent-muted flex flex-wrap items-center gap-2 text-xs'>
                          <span class='agent-turn-status' data-turn-status={turn.status}>{statuses[turn.status]?.() ?? turn.status}</span>
                          {#if turn.plan}<span>{turn.plan.modelId ?? ''} · {modes[turn.plan.resolvedMode]?.() ?? turn.plan.resolvedMode} · {reasons[turn.plan.reason]?.() ?? turn.plan.reason}</span>{/if}
                          {#if turn.compressed}<span>{m.compacted()}</span>{/if}
                          {#if turn.estimate}<span>{m.estimated()} {turn.estimate.used}{turn.estimate.size
                            ? ` / ${turn.estimate.size}`
                            : ''}</span>{/if}
                          {#if ['failed', 'cancelled', 'unknown'].includes(turn.status)}
                            <button class='btn btn-ghost btn-xs' onclick={() => { draft = turn.text }}>{m.retry()}</button>
                          {/if}
                        </div>
                      </article>
                    {/each}
                  {/if}
                  {#each approvals as event (event.approvalId)}
                    {#if event.approvalId}
                      {@const id = event.approvalId}
                      <div class='agent-acp-request agent-acp-permission min-w-0'>
                        <AcpPermission description={event.summary} options={approvalOptions} onselect={option => allow(id, option)}
                                       pending={pendingReplies.get(id)} disabled={lastTurn?.status === 'cancelling'} />
                      </div>
                    {/if}
                  {/each}
                  {#each elicitations as event (event.id)}
                    {#if event.id}
                      {@const id = event.id}
                      {@const request = toAcpElicitation(event)}
                      <div class='agent-acp-request min-w-0'>
                        {#if request}
                          <AcpElicitation {request} {agentName} validateUrl={url => !core.sanitize.sanitizeText(url).includes('[REDACTED]')} onrespond={response => respond(id, response)}
                                          pending={pendingReplies.has(id)} disabled={lastTurn?.status === 'cancelling'} />
                        {:else}
                          <AcpPermission description={m.acp_form_unavailable()} options={[approvalOptions[3]]}
                                         onselect={() => respond(id, { action: 'decline' })} pending={pendingReplies.has(id)
                                           ? 'deny'
                                           : undefined} />
                        {/if}
                      </div>
                    {/if}
                  {/each}
                  {#if tools.length && !desktopResults}
                    <button class='btn btn-ghost btn-sm self-start' onclick={() => openResults('activity')} aria-haspopup='dialog'><span class='icon-[tabler--tool] agent-icon' aria-hidden='true'></span>{m.activity()} <span class='agent-muted'>{tools.length}</span></button>
                  {/if}
                </div>

                {#if task && !task.archived}
                  <form class='agent-composer mx-auto w-full max-w-3xl shrink-0 rounded-2xl border p-3' onsubmit={(event) => {
                    event.preventDefault()
                    void submit()
                  }}>
                    {#if attachments.length}
                      <div class='mb-2 flex flex-wrap gap-1'>
                        {#each attachments as file (file.id)}
                          <button type='button' class='btn btn-sm btn-ghost border agent-divider' onclick={() => { attachments = attachments.filter(item => item.id !== file.id) }}><span class='icon-[tabler--paperclip] agent-icon'></span>{file.title}<span class='icon-[tabler--x] agent-icon'></span></button>
                        {/each}
                      </div>
                    {/if}
                    {#if nativeOptions.length}
                      <details class='agent-acp-settings agent-acp-disclosure mb-1'>
                        <summary class='cursor-pointer rounded-md px-2 py-1.5 text-xs font-medium'>{m.acp_session_settings()}</summary>
                        <div class='mt-1 max-h-48 overflow-auto'>
                          <AcpConfigOptions options={nativeOptions} onchange={configure} pending={configuring} disabled={running || pending} />
                        </div>
                      </details>
                    {/if}
                    <textarea aria-label={m.message()} placeholder={m.placeholder()} class='w-full resize-y rounded-lg bg-transparent px-2 py-1.5 text-sm outline-none' rows='3' maxlength='24000' bind:value={draft} bind:this={messageInput}
                              onkeydown={(event) => {
                                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.isComposing) {
                                  event.preventDefault()
                                  void submit()
                                }
                              }}></textarea>
                    <div class='flex flex-wrap items-center justify-between gap-2'>
                      <div class='flex flex-wrap items-center gap-1'>
                        <button type='button' class='btn btn-ghost btn-square btn-sm' aria-label={m.attach()} title={m.attach()} onclick={() => attachmentInput?.click()}><span class='icon-[tabler--paperclip] agent-icon'></span></button>
                        {#if home.speech.asr}
                          <button type='button' class='btn btn-ghost btn-square btn-sm' aria-label={recording
                            ? m.stop_record()
                            : m.microphone()} title={recording
                            ? m.stop_record()
                            : m.microphone()} onclick={voiceRecord}><span class={recording ? 'icon-[tabler--player-stop] agent-icon text-error' : 'icon-[tabler--microphone] agent-icon'}></span></button>
                          <button type='button' class='btn btn-ghost btn-square btn-sm' aria-label={m.audio_file()} title={m.audio_file()} onclick={() => audioInput?.click()}><span class='icon-[tabler--wave-sine] agent-icon'></span></button>
                        {/if}
                        <details class='dropdown dropdown-top'>
                          <summary class='btn btn-ghost btn-sm' onclick={() => showKnowledge()}><span class='icon-[tabler--books] agent-icon'></span>{m.choose_knowledge()}{chosenKnowledge.length
                            ? ` · ${chosenKnowledge.length}`
                            : ''}</summary>
                          <div class='dropdown-content z-30 mb-2 max-h-52 w-56 overflow-auto rounded-lg border agent-divider bg-base-100 p-2 shadow'>
                            {#each knowledge as base (base.id)}
                              <label class='flex gap-2 p-1 text-sm'><input type='checkbox' class='checkbox checkbox-sm' bind:group={chosenKnowledge} value={base.id} />{base.title}</label>
                            {/each}
                            {#if knowledgeLoading}<span role='status'>{m.loading()}</span>
                            {:else if knowledgeCursor || knowledgeError}
                              <button type='button' class='btn btn-ghost btn-xs' onclick={() => showKnowledge(knowledgeCursor)}>{knowledgeError
                                ? m.retry()
                                : m.load_more()}</button>
                            {:else if !knowledge.length}
                              <p class='agent-muted p-2 text-xs'>{m.empty_list()}</p>
                            {/if}
                          </div>
                        </details>
                        {#if home.skills.length}
                          <details class='dropdown dropdown-top'>
                            <summary class='btn btn-ghost btn-sm'>{m.skills()}</summary>
                            <div class='dropdown-content z-30 mb-2 w-48 rounded-lg border agent-divider bg-base-100 p-2 shadow'>
                              {#each home.skills as skill (skill.id)}
                                <label class='flex gap-2 p-1 text-sm'><input type='checkbox' class='checkbox checkbox-sm' bind:group={chosenSkills} value={skill.id} />{skill.id === 'data-visualization'
                                  ? m.data_visualization()
                                  : skill.title}</label>
                              {/each}
                            </div>
                          </details>
                        {/if}
                        <button type='button' class='btn btn-ghost btn-square btn-sm' aria-label={m.use_memory()} aria-pressed={useMemory} title={m.use_memory()} onclick={() => { useMemory = !useMemory }}>
                          <span class={`icon-[tabler--brain] agent-icon ${useMemory ? 'text-primary' : ''}`}></span>
                        </button>
                      </div>
                      <div class='flex items-center gap-1'>
                        {#if commands.length}
                          <div class='agent-acp-commands'>
                            <AcpCommandMenu {commands} disabled={running || pending} onselect={(command) => {
                              const prefix = `/${command.name}`
                              draft = draft.startsWith('/')
                                ? draft.replace(/^\/\S*/u, prefix)
                                : `${prefix} ${draft}`
                              messageInput?.focus()
                            }} />
                          </div>
                        {/if}
                        <button type='button' class='btn btn-ghost btn-sm max-w-48' onclick={() => navigatePane('settings')}><span class='truncate'>{home.agents.find(agent => agent.id === task?.settings.agentId)?.name ?? m.backend()}</span> · {modes[task.settings.mode]?.()}</button>
                        {#if running && lastTurn?.receipt}
                          {@const id = lastTurn.id}
                          <AcpStopButton onstop={() => stopTurn(id)} pending={stopping === id || lastTurn.status === 'cancelling'} />
                        {:else}
                          <button class='btn btn-primary btn-sm' type='submit' disabled={pending || running || !draft.trim() || !task.settings.agentId}><span class='icon-[tabler--arrow-up] agent-icon'></span>{pending
                            ? m.submitting()
                            : m.send()}</button>
                        {/if}
                      </div>
                    </div>
                    {#if !home.agents.length}<p class='agent-muted mt-2 px-2 text-xs'>{m.backend_offline()}</p>{/if}
                    <input type='file' class='hidden' bind:this={attachmentInput} onchange={attach} />
                    <input type='file' class='hidden' accept='audio/wav,audio/mpeg' bind:this={audioInput} onchange={voiceInput} />
                  </form>
                {/if}
                {#if rename && task}
                  <form class='mx-auto flex w-full max-w-3xl gap-2 pt-2' onsubmit={(event) => {
                    event.preventDefault()
                    if (task)
                      void change({ type: 'rename', id: task.id, title: renameTitle })
                    rename = false
                  }}>
                    <input class='input flex-1' aria-label={m.rename_task()} bind:value={renameTitle} required maxlength='120' />
                    <button class='btn btn-primary'>{m.save()}</button>
                    <button type='button' class='btn btn-ghost' onclick={() => { rename = false }}>{m.cancel()}</button>
                  </form>
                {/if}
              </div>
            {/if}
          </WorkspaceLayout>
        {/snippet}
      </SplitPane>
    </SplitPane>

    {#snippet resultContents()}
      <div class='agent-result-tabs flex shrink-0 items-center gap-1 overflow-x-auto px-3 pb-2' role='group' aria-label={m.results_panel()}>
        {#each Object.entries(tabs) as [name, label] (name)}
          <button type='button' class:btn-active={name === tab} class='btn btn-ghost btn-xs' aria-pressed={name === tab} onclick={() => { tab = name as keyof typeof tabs }}>{label()}</button>
        {/each}
      </div>
      <div class='agent-result-content flex min-h-0 flex-1 flex-col gap-2 overflow-auto px-3 py-3'>
        {#if tab === 'activity'}
          {#if usage}<div class='agent-muted text-xs'>{m.native_usage()} {usage.used} / {usage.size}</div>{/if}
          {#each tools as tool (tool.key)}
            <div class='agent-acp-tool agent-acp-disclosure min-w-0'>
              <AcpToolCard title={tool.title ?? tool.kind ?? m.activity()} kind={tool.kind} status={tool.status} input={tool.input} output={tool.result}>
                {#each tool.content as item, index (index)}
                  {#if item.type === 'diff'}
                    <div class='agent-acp-diff min-w-0'><AcpDiff path={item.path} oldText={item.oldText} newText={item.newText} truncated={item.truncated} /></div>
                  {:else if item.snapshot}
                    <div class='agent-acp-terminal min-w-0'>
                      <AcpTerminal output={item.snapshot.output ?? ''} exitCode={item.snapshot.exitCode}
                                   signal={item.snapshot.signal} truncated={item.snapshot.truncated} />
                    </div>
                  {/if}
                {/each}
              </AcpToolCard>
            </div>
          {:else}<p class='agent-muted px-1 text-sm'>{m.empty_activity()}</p>{/each}
        {:else if tab === 'sources'}
          {#each sources as source (source.id)}
            <details class='rounded-xl border agent-divider bg-base-100 p-3 text-sm'>
              <summary class='cursor-pointer font-medium'>{source.title}</summary><p class='agent-muted mt-2 whitespace-pre-wrap break-words text-sm'>{source.excerpt}</p>
            </details>
          {:else}<p class='agent-muted px-1 text-sm'>{m.empty_sources()}</p>{/each}
        {:else if tab === 'artifacts'}
          {#each artifacts as item (item.id)}
            {#if item.id}<div class='rounded-xl border agent-divider bg-base-100 p-3'>
              <p class='break-all text-sm font-medium'>{item.name || item.id}</p>
              <a class='btn btn-ghost btn-xs mt-2' href={resolve(`/api/workspace?download=${encodeURIComponent(item.id)}`)}>{m.download()}</a>
              {#if item.name === 'workspace.patch'}<button class='btn btn-ghost btn-xs mt-2' onclick={() => inspect(item.id!)}>{m.preview()}</button>{/if}
              {#if item.name !== 'workspace.patch' && home?.workbench?.artifacts}<button class='btn btn-ghost btn-xs mt-2' onclick={async () => {
                if (await navigatePane('artifacts'))
                  artifactSelection = item.id!
              }}>{m.preview()}</button>{/if}
            </div>{/if}
          {:else}<p class='agent-muted px-1 text-sm'>{m.empty_artifacts()}</p>{/each}
        {:else if preview}
          <ul class='agent-muted list-inside list-disc text-xs'>{#each preview.files as changed (changed)}<li class='break-all'>{changed}</li>{/each}</ul>
          <AcpDiff path={preview.title} patch={preview.patch} truncated={preview.partial} />
          <div class='flex flex-wrap gap-1'><button class='btn btn-primary btn-sm' onclick={() => { confirmPublish = true }}>{m.publish()}</button><a class='btn btn-sm' href={resolve(`/api/workspace?download=${encodeURIComponent(previewId)}`)}>{m.download()}</a></div>
          {#if publishResult}<div class='break-all text-xs text-success' role='status'>{publishResult}</div>{/if}
        {:else}
          <p class='agent-muted px-1 text-sm'>{m.empty_artifacts()}</p>
        {/if}
      </div>
    {/snippet}
    {#snippet results()}
      <aside aria-label={m.results_panel()} class='agent-rail agent-divider flex min-h-0 min-w-0 flex-1 flex-col border-l'>
        <h2 class='px-4 pt-4 pb-3 text-sm font-semibold'>{m.results_panel()}</h2>
        {@render resultContents()}
      </aside>
    {/snippet}
    {#if pane === 'workspace' && !desktopResults && showResults}
      <div class='absolute top-0 left-0'>
        <Drawer bind:open={showResults} title={m.results_panel()} width='min(100vw, 28rem)' class='h-dvh min-h-0 gap-0 bg-base-100'>
          {@render resultContents()}
        </Drawer>
      </div>
    {/if}
    <Confirm bind:open={confirmPublish} title={m.publish()} message={m.confirm_publish()} confirmText={m.publish()} loading={publishing} onconfirm={publish} />
  </div>
{/if}
