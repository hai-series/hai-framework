<script lang='ts'>
  import type { VisionAnalysis } from '#lib/services/photos.js'
  import { resolve } from '$app/paths'
  import { Button, Card, Progress, Tag, Textarea } from '@h-ai/ui'
  import { ui } from '@h-ai/ui/toast'
  import { onDestroy } from 'svelte'
  import PhotoHistory from '#lib/components/PhotoHistory.svelte'
  import * as m from '#lib/paraglide/messages.js'
  import { recognize } from '#lib/services/photos.js'

  const photoActionClass = 'h-auto min-h-24 min-w-0 flex-col gap-2 border-base-content/25 bg-base-100 px-2 py-3 whitespace-normal wrap-anywhere hover:bg-base-200 hover:text-base-content'
  let camera: HTMLInputElement
  let album: HTMLInputElement
  let history: PhotoHistory
  let revision = 0
  let guest = $state(false)
  let file = $state<File | null>(null)
  let previewUrl = $state<string>('')
  let prompt = $state('')
  let loading = $state(false)
  let errorMessage = $state('')
  let result = $state<VisionAnalysis | null>(null)
  onDestroy(() => {
    revision++
    if (previewUrl)
      URL.revokeObjectURL(previewUrl)
  })

  function onFileChange(event: Event) {
    const input = event.target as HTMLInputElement
    const selected = input.files?.[0] ?? null
    if (!selected)
      return
    input.value = ''
    revision++
    result = null
    guest = false
    loading = false
    file = selected
    errorMessage = ''

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl)
      previewUrl = ''
    }

    previewUrl = URL.createObjectURL(selected)
  }

  async function analyze() {
    if (!file) {
      ui.toast.error(m.discover_error_no_file())
      return
    }

    if (loading)
      return
    const current = ++revision
    loading = true
    result = null
    guest = false
    errorMessage = ''
    const response = await recognize(file, prompt)
    if (current !== revision)
      return
    loading = false
    if (response.status === 'ok') {
      result = response.data.analysis
      void history.reload()
    }
    else if (response.status === 'guest') {
      guest = true
    }
    else {
      errorMessage = m.discover_error_failed()
    }
  }
</script>

<svelte:head>
  <title>{m.discover_title()} - {m.app_title()}</title>
</svelte:head>

<div class='mx-auto w-full max-w-2xl space-y-6 px-4 py-5 sm:px-8 sm:py-9'>
  <div class='space-y-5'>
    <h1 class='text-2xl font-semibold tracking-tight sm:text-3xl'>{m.home_start()}</h1>
    <div class='rounded-box border border-base-content/10 bg-base-200/60 p-4 sm:p-5'>
      {#if previewUrl}
        <div class='mb-4 overflow-hidden rounded-field bg-base-100'>
          <img src={previewUrl} alt={m.discover_preview_alt()} class='max-h-72 w-full object-contain' />
        </div>
      {/if}
      <div class='grid grid-cols-2 gap-3'>
        <Button variant='outline' class={photoActionClass} onclick={() => camera.click()}>
          <span class='icon-[tabler--camera] size-7 hai-fg-primary' aria-hidden='true'></span>{m.discover_take_photo()}
        </Button>
        <input bind:this={camera} type='file' hidden accept='image/*' capture='environment' onchange={onFileChange} />
        <Button variant='outline' class={photoActionClass} onclick={() => album.click()}>
          <span class='icon-[tabler--photo] size-7 hai-fg-primary' aria-hidden='true'></span>{m.discover_select_photo()}
        </Button>
        <input bind:this={album} type='file' hidden accept='image/*' onchange={onFileChange} />
      </div>
      <p class='mt-3 text-center text-xs leading-5 text-pretty text-base-content/80'>{m.discover_upload_hint()}</p>
      {#if guest}
        <a class='link mt-2 flex min-h-11 items-center justify-center text-sm hai-fg-primary' href={resolve('auth/login')}>{m.profile_guest_login_hint()}</a>
      {:else if errorMessage}
        <p role='alert' class='mt-3 flex items-start gap-2 text-sm wrap-anywhere hai-fg-error'>
          <span class='icon-[tabler--alert-circle] mt-0.5 size-4 shrink-0' aria-hidden='true'></span>{errorMessage}
        </p>
      {/if}
    </div>
    <div>
      <label class='mb-1 block text-sm font-medium' for='vision-prompt'>
        {m.discover_prompt_label()}
      </label>
      <Textarea
        id='vision-prompt'
        bind:value={prompt}
        placeholder={m.discover_prompt_placeholder()}
        rows={3}
      />
    </div>
    <Button variant='primary' class='min-h-12 w-full' loading={loading} onclick={analyze}>
      {#if loading}
        {m.discover_analyzing()}
      {:else}
        <span class='icon-[tabler--sparkles] size-5' aria-hidden='true'></span>
        {m.discover_analyze()}
      {/if}
    </Button>
  </div>

  <!-- 识别结果 -->
  {#if result}
    <Card shadow='sm' title={m.discover_result()}>
      <div class='space-y-3'>
        <div class='bg-base-200 rounded-xl p-3'>
          <p class='font-medium text-sm'>{result.summary}</p>
          {#if result.details.length > 0}
            <ul class='mt-2 space-y-1 list-disc list-inside text-sm text-base-content/80'>
              {#each result.details as detail, detailIndex (`${detailIndex}:${detail}`)}
                <li>{detail}</li>
              {/each}
            </ul>
          {/if}
        </div>

        <div class='flex flex-wrap gap-2 items-center'>
          <span class='text-sm text-base-content/70'>{m.discover_tags()}:</span>
          {#each result.tags as tag, tagIndex (`${tagIndex}:${tag}`)}
            <Tag text={tag} variant='primary' outline size='sm' />
          {/each}
        </div>

        {#if result.confidence == null}
          <p class='text-sm text-base-content/80'>{m.discover_confidence()} · {m.discover_confidence_unknown()}</p>
        {:else}
          <p class='text-sm text-base-content/80'>{m.discover_confidence()} · {Math.round(result.confidence * 100)}%</p>
          <Progress value={Math.round(result.confidence * 100)} max={100} variant='primary' />
        {/if}
      </div>
    </Card>
  {/if}

  <PhotoHistory bind:this={history} />
</div>
