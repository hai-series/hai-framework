<!--
  @component Card
  卡片组件，默认使用轻阴影，可选边框。

  @example
  ```ts
  import { mount, unmount, createRawSnippet } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { Card } from '@h-ai/ui'
  const props: ComponentProps<typeof Card> = { title: '个人资料', bordered: true, children: createRawSnippet(() => ({ render: () => "<span>资料内容</span>" })) }
  const component = mount(Card, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { CardProps, DataAttributes } from '../../types.js'
  import { attachGlassPointer } from '../../internal/glass-pointer.js'
  import { cn, getDataAttributes } from '../../utils.js'

  const {
    title = '',
    bordered = false,
    shadow = 'sm',
    padding = 'md',
    class: className = '',
    header,
    footer,
    children,
    ...restProps
  }: CardProps & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  const paddingMap = {
    'none': 'p-0',
    'xs': 'p-2',
    'sm': 'p-3',
    'md': 'p-4',
    'lg': 'p-6',
    'xl': 'p-8',
    '2xl': 'p-10',
    '3xl': 'p-12',
    '4xl': 'p-16',
  }

  const shadowMap = {
    true: 'shadow-(--hai-shadow-md)',
    false: '',
    sm: 'shadow-(--hai-shadow-sm)',
    md: 'shadow-(--hai-shadow-md)',
    lg: 'shadow-(--hai-shadow-lg)',
  }

  const cardClass = $derived(
    cn(
      'card min-w-0 bg-base-100 rounded-(--hai-radius-lg) text-(length:--hai-font-size-md)',
      bordered && 'border border-base-300',
      typeof shadow === 'boolean'
        ? shadowMap[String(shadow) as 'true' | 'false']
        : shadowMap[shadow],
      className,
    ),
  )

  const bodyClass = $derived(
    cn(
      'card-body min-h-0 min-w-0 text-(length:--hai-font-size-md)',
      padding === 'none' && 'gap-0',
      paddingMap[padding],
    ),
  )
</script>

<div {...dataAttributes} {@attach attachGlassPointer} class={cardClass}>
  <div class={bodyClass}>
    {#if header}
      <div class='card-title min-w-0 flex-wrap text-base font-semibold leading-snug wrap-anywhere'>
        {@render header()}
      </div>
    {:else if title}
      <h2 class='card-title min-w-0 flex-wrap text-base font-semibold leading-snug wrap-anywhere'>{title}</h2>
    {/if}

    {#if children}
      {@render children()}
    {/if}

    {#if footer}
      <div class='card-actions mt-auto flex-wrap justify-end pt-3'>
        {@render footer()}
      </div>
    {/if}
  </div>
</div>
