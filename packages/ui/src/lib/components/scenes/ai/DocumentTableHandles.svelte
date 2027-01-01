<script lang='ts'>
  import type { TableCommand } from './document-commands.js'
  import { uiM } from '../../../messages.js'
  import Popover from '../../compounds/Popover.svelte'

  const { cell, actions, run }: {
    cell: HTMLTableCellElement
    actions: readonly (readonly [TableCommand, string, string])[]
    run: (action: TableCommand, anchor: HTMLTableCellElement) => void
  } = $props()
  let rowMenu = $state(false)
  let columnMenu = $state(false)
  let box = $state.raw<{ left: number, right: number, top: number, bottom: number, row: number, column: number, middle: number, center: number, clippedBottom: boolean }>()

  // 将控件放在正文之外，避免选区、表格复制和 Markdown 回写带上按钮。
  $effect(() => {
    const selected = cell
    const table = selected.closest('table')
    const wrap = table?.parentElement
    const shell = selected.closest('.hai-ai-doc-shell')
    const scroll = selected.closest('.hai-ai-doc-scroll')
    if (!table || !wrap || !shell || !scroll)
      return
    rowMenu = false
    columnMenu = false
    const update = () => {
      const frame = shell.getBoundingClientRect()
      const view = scroll.getBoundingClientRect()
      const edge = wrap.getBoundingClientRect()
      const current = selected.getBoundingClientRect()
      const top = Math.max(view.top + 16, edge.top - 16)
      const bottom = Math.min(view.bottom - 16, edge.bottom + 16)
      if (bottom - top < 44 || edge.bottom < view.top || edge.top > view.bottom) {
        box = undefined
        return
      }
      // 滚动边界处把超出视野的操作移到外侧留白，不能盖住表头或正在输入的单元格。
      const clippedTop = top > edge.top - 14
      const clippedBottom = bottom < edge.bottom + 14
      const right = edge.right - frame.left + 16
      const column = Math.min(edge.right - 14, Math.max(edge.left + 14, current.left + current.width / 2)) - frame.left
      box = {
        left: edge.left - frame.left - 16,
        right,
        top: top - frame.top,
        bottom: bottom - frame.top,
        row: Math.min(bottom, Math.max(top, current.top + current.height / 2)) - frame.top,
        column: clippedTop ? right : column,
        middle: (top + bottom) / 2 - frame.top,
        center: clippedBottom
          ? right
          : edge.left + edge.width / 2 - frame.left,
        clippedBottom,
      }
    }
    const observer = typeof ResizeObserver === 'undefined'
      ? undefined
      : new ResizeObserver(update)
    for (const element of [shell, scroll, wrap, table, selected])
      observer?.observe(element)
    window.addEventListener('scroll', update, true)
    window.addEventListener('resize', update)
    update()
    return () => {
      observer?.disconnect()
      window.removeEventListener('scroll', update, true)
      window.removeEventListener('resize', update)
    }
  })

  function apply(action: TableCommand) {
    columnMenu = false
    rowMenu = false
    run(action, cell)
  }

  function append(row: boolean) {
    const table = cell.closest('table')
    if (!table)
      return
    const last = row
      ? table.rows[table.rows.length - 1]?.cells[cell.cellIndex]
      : cell.closest('tr')?.cells[table.rows[0]!.cells.length - 1]
    if (last)
      run(row ? 'rowBelow' : 'columnRight', last)
  }
</script>

{#snippet menu(row: boolean)}
  <div class='grid min-w-32 gap-1'>
    {#each actions as [action, icon, label] (action)}
      {#if row
        ? ['rowAbove', 'rowBelow', 'deleteRow'].includes(action)
        : ['columnLeft', 'columnRight', 'deleteColumn'].includes(action)}
        <button type='button' class={[
          'btn btn-ghost justify-start',
          {
            'text-error': action.startsWith('delete'),
          },
        ]}
                disabled={((action === 'rowAbove' || action === 'deleteRow') && cell.tagName === 'TH')
                  || (action === 'deleteColumn' && cell.parentElement?.childElementCount === 1)}
                onclick={() => apply(action)}>
          <span class={icon}></span>{label}
        </button>
      {/if}
    {/each}
  </div>
{/snippet}

{#if box}
  <div class='handle' data-table-row style:left={`${box.left}px`} style:top={`${box.row}px`}>
    <Popover nativeTrigger bind:open={rowMenu} triggerClass='edge-button' ariaLabel={uiM('markdown_row_actions')} align='start'>
      {#snippet triggerContent()}
        <span class='icon-[tabler--dots-vertical]' aria-hidden='true' title={uiM('markdown_row_actions')}></span>
        <span class='sr-only'>{uiM('markdown_row_actions')}</span>
      {/snippet}
      {@render menu(true)}
    </Popover>
  </div>
  <div class='handle' data-table-column style:left={`${box.column}px`} style:top={`${box.top}px`}>
    <Popover nativeTrigger bind:open={columnMenu} triggerClass='edge-button' ariaLabel={uiM('markdown_column_actions')}>
      {#snippet triggerContent()}
        <span class='icon-[tabler--dots]' aria-hidden='true' title={uiM('markdown_column_actions')}></span>
        <span class='sr-only'>{uiM('markdown_column_actions')}</span>
      {/snippet}
      {@render menu(false)}
    </Popover>
  </div>
  <button type='button' class='handle edge-button' style:left={`${box.center}px`} style:top={`${box.bottom}px`}
          title={uiM('markdown_append_row')} aria-label={uiM('markdown_append_row')} onclick={() => append(true)}>
    <span class={box.clippedBottom ? 'icon-[tabler--row-insert-bottom]' : 'icon-[tabler--plus]'}></span>
  </button>
  {#if box.bottom - box.top >= 84 || (box.column !== box.right && !box.clippedBottom)}
    <button type='button' class='handle edge-button' style:left={`${box.right}px`} style:top={`${box.middle}px`}
            title={uiM('markdown_append_column')} aria-label={uiM('markdown_append_column')} onclick={() => append(false)}>
      <span class='icon-[tabler--plus]'></span>
    </button>
  {/if}
{/if}

<style>
  .handle {
    position: absolute;
    z-index: 5;
    transform: translate(-50%, -50%);
    line-height: 0;
  }
  .handle.edge-button, .handle :global(.edge-button) {
    display: grid;
    place-items: center;
    width: 1.625rem;
    height: 1.625rem;
    border-radius: var(--radius-field);
    border: 1px solid var(--color-base-300);
    background: var(--color-base-100);
    color: color-mix(in oklab, var(--color-primary) 65%, var(--color-base-content));
    cursor: pointer;
    box-shadow: var(--shadow-soft);
  }
  .handle :global([class*='icon-']) { width: 1rem; height: 1rem; }
  .handle.edge-button:is(:hover,:focus-visible), .handle :global(.edge-button:is(:hover,:focus-visible,[aria-expanded='true'])) {
    color: var(--color-primary-content);
    background: var(--color-primary);
    border-color: var(--color-primary);
  }
  @media (pointer: coarse) {
    .handle.edge-button::before, .handle :global(.edge-button)::before {
      content: '';
      position: absolute;
      inset: -.5rem;
    }
  }
</style>
