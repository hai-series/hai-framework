<!--
  @component TreeView
  可搜索目录，筛选时临时展开命中路径，清空后恢复手动展开状态。
  @example
  ```ts
  import type { ComponentProps } from 'svelte'
  import { TreeView } from '@h-ai/ui'
  const props: ComponentProps<typeof TreeView> = { nodes: [{ id: 'src', label: 'src', icon: 'icon-[tabler--folder]' }], searchable: true }
  ```
-->
<script lang='ts'>
  import type { Snippet } from 'svelte'
  import type { DataAttributes, TreeNode } from '../../types.js'
  import { tick } from 'svelte'
  import { SvelteSet } from 'svelte/reactivity'
  import { uiM } from '../../messages.js'
  import { cn, getDataAttributes } from '../../utils.js'

  let {
    nodes,
    searchable = false,
    query = $bindable(''),
    selected = $bindable(),
    expanded = $bindable([]),
    onselect,
    item,
    ariaLabel,
    class: className,
    ...restProps
  }: DataAttributes & {
    nodes: readonly TreeNode[]
    searchable?: boolean
    query?: string
    selected?: string
    expanded?: string[]
    onselect?: (id: string) => void
    item?: Snippet<[TreeNode, boolean]>
    ariaLabel?: string
    class?: string
  } = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))

  let tree: HTMLDivElement
  let focused = $state<string>()
  const term = $derived(query.trim().toLocaleLowerCase())
  // 搜索时可临时收起路径，新的查询恢复完整的匹配路径。
  let collapsed = $derived.by(() => {
    void term
    return new Set<string>()
  })
  const rows = $derived.by(() => {
    const result: { node: TreeNode, level: number, parent?: string, open: boolean, branch: boolean }[] = []
    const expandedIds = new Set(expanded)
    function visit(items: readonly TreeNode[], level: number, parent?: string) {
      for (const node of items) {
        const branch = !!node.children?.length
        const open = branch && (!!term || expandedIds.has(node.id))
        const index = result.push({ node, parent, level, open, branch }) - 1
        if (node.children && open)
          visit(node.children, level + 1, node.id)
        if (term && collapsed.has(node.id) && result.length > index + 1) {
          result.length = index + 1
          result[index]!.open = false
        }
        else if (term && result.length === index + 1) {
          if (![node.label, node.description ?? ''].some(text => text.toLocaleLowerCase().includes(term))) {
            result.pop()
          }
          else {
            result[index] = {
              node,
              parent,
              level,
              open: false,
              branch: false,
            }
          }
        }
      }
    }
    visit(nodes, 1)
    return result
  })
  const tabStop = $derived(rows.find(row => row.node.id === focused)
    ?? rows.find(row => row.node.id === selected) ?? rows[0])

  function toggle(id: string) {
    if (term) {
      const next = new SvelteSet(collapsed)
      if (next.has(id))
        next.delete(id)
      else
        next.add(id)
      collapsed = next
      return
    }
    expanded = expanded.includes(id)
      ? expanded.filter(key => key !== id)
      : [...expanded, id]
  }

  function select(id: string) {
    selected = id
    onselect?.(id)
  }

  async function move(index: number) {
    await tick()
    tree?.querySelectorAll<HTMLElement>('[role="treeitem"]')[index]?.focus()
  }

  function keydown(event: KeyboardEvent, index: number) {
    const { branch, open, node, parent } = rows[index]!
    switch (event.key) {
      case 'ArrowDown':
        void move(index + 1)
        break
      case 'ArrowUp':
        void move(index - 1)
        break
      case 'Home':
        void move(0)
        break
      case 'End':
        void move(rows.length - 1)
        break
      case 'ArrowRight':
        if (open)
          void move(index + 1)
        else if (branch)
          toggle(node.id)
        break
      case 'ArrowLeft':
        if (open)
          toggle(node.id)
        else if (parent !== undefined)
          void move(rows.findIndex(row => row.node.id === parent))
        break
      case 'Enter':
      case ' ':
        select(node.id)
        break
      default: return
    }
    event.preventDefault()
  }
</script>

<div {...dataAttributes} class={cn('min-w-0 space-y-3 text-sm', className)}>
  {#if searchable}
    <div class='relative'>
      <span class='icon-[tabler--search] pointer-events-none absolute start-3 top-1/2 z-1 size-4 -translate-y-1/2 text-base-content/55' aria-hidden='true'></span>
      <input class='input w-full ps-9 text-sm' type='search' bind:value={query} aria-label={uiM('tree_search')} placeholder={uiM('tree_search')} />
    </div>
  {/if}
  <div bind:this={tree} role='tree' aria-label={ariaLabel ?? uiM('tree_name')}>
    {#each rows as row, index (row.node.id)}
      {const { node, level, branch, open } = $derived(row)}
      <div role='treeitem' aria-level={level} aria-selected={node.id === selected}
           aria-expanded={branch ? open : undefined}
           tabindex={tabStop?.node.id === node.id
             ? 0
             : -1}
           class='flex min-h-10 cursor-pointer items-center gap-1.5 rounded-field py-1.5 pr-2 hover:bg-base-200 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--hai-focus-color) aria-selected:bg-primary/10 aria-selected:font-medium pointer-coarse:min-h-11'
           style:padding-left={`${level - 1}rem`}
           onfocus={() => focused = node.id}
           onkeydown={event => keydown(event, index)}
           onclick={(event) => {
             event.currentTarget.focus()
             if (branch && event.target instanceof Element && event.target.closest('[data-tree-toggle]'))
               toggle(node.id)
             else
               select(node.id)
           }}>
        <span data-tree-toggle aria-hidden='true' class='grid size-7 shrink-0 place-items-center rounded-field text-base-content/60'>
          {#if branch}
            <span class={cn('icon-[tabler--chevron-right] size-4', open && 'rotate-90')}></span>
          {/if}
        </span>
        {#if node.icon}
          <span data-tree-icon aria-hidden='true' class='grid size-5 shrink-0 place-items-center'>
            {#if typeof node.icon === 'string'}
              <span class={cn('size-[1.125rem]', node.icon)}></span>
            {:else if typeof node.icon === 'function'}
              {@render node.icon(node.id === selected, open)}
            {/if}
          </span>
        {/if}
        {#if item}
          {@render item(node, node.id === selected)}
        {:else}
          <span class='min-w-0 wrap-anywhere'>
            {node.label}
            {#if node.description}<span class='mt-0.5 block text-xs font-normal text-base-content/65'>{node.description}</span>{/if}
          </span>
        {/if}
      </div>
    {/each}
  </div>
  {#if !rows.length}<p role='status' class='p-4 text-center text-base-content/65'>{uiM(term ? 'tree_no_match' : 'tree_empty')}</p>{/if}
</div>

<style>
  [role='treeitem'][aria-selected='true'] {
    color: color-mix(in oklab, var(--color-primary) 65%, var(--color-base-content));
  }
</style>
