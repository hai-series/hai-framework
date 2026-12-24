<script lang='ts'>
  import type { Values } from './examples.js'
  import { Button, Progress } from '@h-ai/ui/components/primitives/index'
  import { onDestroy } from 'svelte'
  import * as m from '#lib/paraglide/messages.js'

  interface Props {
    properties: Values
    report: (event: string) => void
  }
  const { properties, report }: Props = $props()

  // 只模拟每次提交后的计数。重置后恢复调试面板中的 value 和 max。
  const total = 230
  let phase = $state<'idle' | 'preview' | 'running' | 'stopped' | 'done'>('idle')
  let processed = $state(0)
  let timer: ReturnType<typeof setTimeout> | undefined
  function preview() {
    phase = 'preview'
    report('preview')
  }
  function start() {
    phase = 'running'
    report('confirm')
    function commit() {
      processed = Math.min(total, processed + 100)
      report('batch')
      if (processed < total)
        timer = setTimeout(commit, 800)
      else
        phase = 'done'
    }
    timer = setTimeout(commit, 800)
  }
  function stop() {
    clearTimeout(timer)
    phase = processed ? 'stopped' : 'idle'
    report('stop')
  }
  function reset() {
    processed = 0
    phase = 'idle'
    report('reset')
  }
  onDestroy(() => clearTimeout(timer))
</script>

<div class='space-y-3 text-sm'>
  {#if phase === 'idle'}
    <Progress {...properties} value={Number(properties.value)} />
    <p class='text-base-content/80'>{m.ui_reencrypt_demo()}</p>
  {:else}
    <div class='flex flex-wrap items-center gap-2'>
      <strong class='font-mono'>v1 → v2</strong>
      <span>{m.ui_reencrypt_scope()}</span>
    </div>
    <Progress {...properties} value={processed} max={total} />
    <p aria-live='polite' class='tabular-nums'>{m.ui_reencrypt_count({ done: processed, total, left: total - processed })}</p>
  {/if}
  <div class='flex flex-wrap gap-2'>
    {#if phase === 'preview'}
      <Button size='sm' variant='ghost' onclick={stop}>{m.ui_reencrypt_cancel()}</Button>
      <Button size='sm' variant='primary' onclick={start}>{m.ui_reencrypt_confirm()}</Button>
    {:else if phase === 'running'}
      <Button size='sm' onclick={stop}>{m.ui_reencrypt_stop()}</Button>
    {:else}
      {#if phase !== 'done'}
        <Button size='sm' onclick={preview}>{processed
          ? m.ui_reencrypt_resume()
          : m.ui_reencrypt_preview()}</Button>
      {/if}
      {#if processed}
        <Button size='sm' variant='ghost' onclick={reset}>{m.ui_reencrypt_reset()}</Button>
      {/if}
    {/if}
  </div>
</div>
