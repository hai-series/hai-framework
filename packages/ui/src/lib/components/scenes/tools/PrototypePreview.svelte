<!--
  @component PrototypePreview
  从经过校验的数据渲染静态页面。无效输入或未授权的组件不显示。
  @example
  ```ts
  import { mount } from 'svelte'
  import { PrototypePreview } from '@h-ai/ui'
  const input = {
    version: 'ui/prototype/v1', catalog: 'hai-basic-1',
    pages: [{ id: 'home', root: 'title' }], nodes: [{ id: 'title', kind: 'text', text: 'Hello' }],
  }
  const component = mount(PrototypePreview, { target: document.body, props: { input } })
  ```
-->
<script lang='ts'>
  import type { PrototypePreviewProps } from './prototype.js'
  import Button from '../../primitives/Button.svelte'
  import Input from '../../primitives/Input.svelte'
  import { validatePrototype } from './prototype.js'

  const { input, pageId, allowed }: PrototypePreviewProps = $props()
  const doc = $derived(validatePrototype(input, allowed))
  const page = $derived(pageId === undefined
    ? doc?.pages[0]
    : doc?.pages.find(item => item.id === pageId))
  const nodes = $derived(new Map(doc?.nodes.map(node => [node.id, node])))
</script>

{#snippet renderNode(id: string)}
  {const item = $derived(nodes.get(id))}
  {#if item?.kind === 'stack'}
    <div class={[
      'flex min-w-0 gap-3',
      { 'flex-col': item.direction === 'column', 'flex-wrap': item.direction === 'row' },
    ]}>
      {#each item.children as child (child)}
        {@render renderNode(child)}
      {/each}
    </div>
  {:else if item?.kind === 'text'}
    <span class='whitespace-pre-wrap break-words'>{item.text}</span>
  {:else if item?.kind === 'button'}
    <Button type='button' disabled>{item.label}</Button>
  {:else if item?.kind === 'input'}
    <Input disabled placeholder={item.placeholder} />
  {/if}
{/snippet}

{#if page}
  <div class='max-w-full overflow-auto' inert>
    {@render renderNode(page.root)}
  </div>
{/if}
