<script lang='ts'>
  import type { VisionAnalysis } from '#lib/services/photos.js'
  import { resolve } from '$app/paths'
  import { Button, Card, Progress, Tag, Textarea } from '@h-ai/ui'
  import { ui } from '@h-ai/ui/toast'
  import { onDestroy } from 'svelte'
  import PhotoHistory from '#lib/components/PhotoHistory.svelte'
  import * as m from '#lib/paraglide/messages.js'
  import { recognize } from '#lib/services/photos.js'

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

<div class='mx-auto max-w-2xl p-4 space-y-5'>
  <h1 class='text-xl font-semibold'>{m.discover_title()}</h1>
  <Card shadow='sm'>
    <div class='space-y-3'>
      <div class='flex flex-wrap items-center gap-2'>
        <Button variant='primary' onclick={() => camera.click()}>
          <span class='icon-[tabler--camera] text-lg'></span>{m.discover_take_photo()}
        </Button>
        <input bind:this={camera} type='file' hidden accept='image/*' capture='environment' onchange={onFileChange} />
        <Button variant='outline' onclick={() => album.click()}>
          <span class='icon-[tabler--photo] text-lg'></span>{m.discover_select_photo()}
        </Button>
        <input bind:this={album} type='file' hidden accept='image/*' onchange={onFileChange} />
      </div>
      {#if guest}
        <a class='link' href={resolve('auth/login')}>{m.profile_guest_login_hint()}</a>
      {:else if errorMessage}
        <p role='alert' class='text-error'>{errorMessage}</p>
      {/if}
      <p class='text-xs text-base-content/80'>{m.discover_upload_hint()}</p>

      {#if previewUrl}
        <div class='rounded-xl overflow-hidden border border-base-300 bg-base-200'>
          <img src={previewUrl} alt={m.discover_preview_alt()} class='w-full object-contain max-h-72' />
        </div>
      {/if}

      <label class='label pb-1 font-medium text-sm' for='vision-prompt'>
        {m.discover_prompt_label()}
      </label>
      <Textarea
        id='vision-prompt'
        bind:value={prompt}
        placeholder={m.discover_prompt_placeholder()}
        rows={3}
      />

      <Button variant='primary' class='w-full' loading={loading} onclick={analyze}>
        {#if loading}
          {m.discover_analyzing()}
        {:else}
          <span class='icon-[tabler--sparkles] text-lg'></span>
          {m.discover_analyze()}
        {/if}
      </Button>
    </div>
  </Card>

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
