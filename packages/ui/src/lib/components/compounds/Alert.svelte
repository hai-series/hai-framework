<!--
  @component Alert
  持续信息组件；警告与错误使用 ToastContainer。

  @example
  ```ts
  import { mount, unmount, createRawSnippet } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { Alert } from '@h-ai/ui'
  const props: ComponentProps<typeof Alert> = { title: '服务状态', variant: 'info', children: createRawSnippet(() => ({ render: () => "<span>系统将于今晚进行维护。</span>" })) }
  const component = mount(Alert, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { AlertProps, DataAttributes } from '../../types.js'
  import { uiM } from '../../messages.js'
  import { cn, getAlertVariantClass, getDataAttributes } from '../../utils.js'
  import IconButton from '../primitives/IconButton.svelte'

  const {
    variant = 'info',
    title = '',
    dismissible = false,
    class: className = '',
    onclose,
    children,
    ...restProps
  }: AlertProps & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  let visible = $state(true)

  const alertClass = $derived(
    cn(
      'alert alert-soft shadow-none',
      'flex items-start gap-3 px-4 py-3',
      getAlertVariantClass(variant),
      className,
    ),
  )

  // 图标映射：使用 tabler icon 类
  const iconMap: Record<string, string> = {
    info: 'icon-[tabler--info-circle]',
    success: 'icon-[tabler--circle-check]',
  }

  function handleClose() {
    visible = false
    onclose?.()
  }
</script>

{#if visible}
  <div {...dataAttributes} class={alertClass} role='status'>
    <span class='mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-current/10' aria-hidden='true'>
      <span class='{iconMap[variant] ?? iconMap.info} size-5'></span>
    </span>

    <div class='min-w-0 flex-1 space-y-0.5 text-start text-base-content [overflow-wrap:anywhere]'>
      {#if title}
        <h3 class='font-semibold text-sm'>{title}</h3>
      {/if}
      {#if children}
        <div class='text-sm leading-relaxed text-base-content/80'>
          {@render children()}
        </div>
      {/if}
    </div>

    {#if dismissible}
      <IconButton size='sm' variant='ghost' class='-mr-1 shrink-0 text-base-content/70' label={uiM('common_close')} onclick={handleClose}>
        <span class='icon-[tabler--x] size-4'></span>
      </IconButton>
    {/if}
  </div>
{/if}
