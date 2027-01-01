<script lang='ts'>
  import type { CodeWorkspaceMenuContext, CodeWorkspaceRange, CodeWorkspaceSearchHit } from '@h-ai/ui/components/scenes/code/index'
  import { Button, CodeWorkspace } from '@h-ai/ui'
  import { createCodeWorkspaceDemoSource, redactLocation, reviewAncestors, reviewFindingRange, reviewRules } from '#lib/components/gallery/code-workspace-demo.js'
  import * as m from '#lib/paraglide/messages.js'

  const source = createCodeWorkspaceDemoSource()
  let location = $state('')
  let target = $state.raw<CodeWorkspaceSearchHit>()
  let inspected = $state<{ fileId: string, location: string, text: string }>()
  let draft = $state<{ fileId: string, length: number }>()
  let showReviewTip = $state(false)
  let marked = $state<{ fileId: string, version: string | undefined, range: CodeWorkspaceRange }>()

  function inspectLocation({ file, selection, position, clientX, clientY, openInspector }: CodeWorkspaceMenuContext) {
    inspected = {
      fileId: file.node.id,
      location: `L${position.line}:${position.column} · (${Math.round(clientX)}, ${Math.round(clientY)})`,
      text: selection?.text ?? '',
    }
    openInspector()
  }

  function formatLines(range: CodeWorkspaceRange) {
    const last = range.endColumn === 1 && range.endLine > range.startLine
      ? range.endLine - 1
      : range.endLine
    return last === range.startLine
      ? `L${range.startLine}`
      : `L${range.startLine}–L${last}`
  }
</script>

<div data-testid='code-workspace-demo'>
  <div class='mb-3 flex flex-wrap items-center gap-3'>
    <Button data-testid='code-external' variant='outline' size='sm' onclick={() => target = { ...redactLocation }}>
      <span class='icon-[tabler--file-code] size-4' aria-hidden='true'></span>
      {m.gallery_review_locate()}
    </Button>
    <span class='font-mono text-xs text-base-content/70 wrap-anywhere' data-testid='code-location'>{location}</span>
  </div>
  <CodeWorkspace
    {source}
    size='sm'
    {target}
    onlocationchange={(file, range) => {
      location = !file
        ? ''
        : range
        ? `${file.node.id} · ${formatLines(range)}`
        : file.node.id
    }}
    initialFile={reviewRules}
    initialAncestors={reviewAncestors}
    selectionMenu={[
      {
        id: 'mark',
        icon: 'icon-[tabler--flag]',
        label: m.gallery_code_workspace_mark(),
        run: ({ file, selection, openInspector }) => {
          marked = { fileId: file.node.id, version: file.version, range: selection.range }
          openInspector()
        },
      },
      'copy',
      'find',
    ]}
    contextMenu={[
      'copy',
      'copyPosition',
      {
        id: 'inspect',
        label: m.gallery_code_workspace_inspect(),
        icon: 'icon-[tabler--map-pin]',
        run: inspectLocation,
      },
      'find',
      'goto',
      'selectAll',
    ]}
    markdown={{
      onchange: (file, text) => draft = { fileId: file.node.id, length: text.length },
      slashActions: [
        'table',
        'codeBlock',
        'mermaid',
        'image',
        'heading1',
        'heading2',
        'heading3',
        'heading4',
        'paragraph',
        'bulletList',
        'orderedList',
        'quote',
        'divider',
        {
          id: 'date',
          icon: 'icon-[tabler--calendar]',
          label: m.gallery_code_workspace_date(),
          run: ({ insertText }) => insertText?.(new Date().toISOString().slice(0, 10)),
        },
      ],
    }}
    height='38rem'
  >
    {#snippet inspector({ file, selection, reveal })}
      <div class='grid gap-3 p-3 text-sm'>
        <div>
          <h4 class='font-semibold'>{m.gallery_code_workspace_analysis_file()}</h4>
          <p class='mt-1 break-words font-mono text-xs opacity-75'>{file.node.id}</p>
        </div>

        {#if draft?.fileId === file.node.id}
          <p role='status'>{m.gallery_code_workspace_draft({ count: draft.length })}</p>
        {/if}
        {#if inspected?.fileId === file.node.id}
          <div data-testid='code-inspected'>
            <h4 class='font-semibold'>{m.gallery_code_workspace_inspect()}</h4>
            <p class='font-mono text-xs'>{inspected.location}</p>
            {#if inspected.text}<pre class='max-h-28 overflow-auto text-xs whitespace-pre-wrap wrap-anywhere'>{inspected.text}</pre>{/if}
          </div>
        {/if}

        {#if file.node.id === reviewRules.id}
          <div class='grid gap-1.5 border-y border-base-300 py-3'>
            <span class='badge badge-error badge-outline badge-sm'>{m.gallery_code_workspace_risk_label()}</span>
            <p>{m.gallery_code_workspace_diagnostic()}</p>
            <Button variant='ghost' size='xs' class='justify-self-start' onclick={() => reveal(reviewFindingRange)}>
              {m.gallery_code_workspace_diagnostic_hint({ line: reviewFindingRange.startLine })}
            </Button>
          </div>
        {:else}
          <p>{m.gallery_code_workspace_analysis_empty()}</p>
        {/if}

        <div class='grid gap-1.5'>
          <h4 class='font-semibold'>{m.gallery_code_workspace_analysis_selection()}</h4>
          {#if selection}
            <p>{m.gallery_code_workspace_analysis_preview({
              range: formatLines(selection.range),
            })}</p>
            <pre class='max-h-28 overflow-auto rounded bg-base-200 p-2 text-xs whitespace-pre-wrap wrap-anywhere'><code>{selection.text}</code></pre>
          {:else}
            <p class='opacity-75'>{m.gallery_code_workspace_analysis_select()}</p>
          {/if}
        </div>

        {#if marked && marked.fileId === file.node.id && marked.version === file.version}
          {const range = $derived(marked.range)}
          <div class='grid gap-1.5 border-t border-base-300 pt-3'>
            <p role='status'>{m.gallery_code_workspace_analysis_marked({
              range: formatLines(range),
            })}</p>
            <Button variant='ghost' size='xs' class='justify-self-start' onclick={() => reveal(range)}>
              {m.gallery_code_workspace_show_selection()}
            </Button>
          </div>
        {/if}
      </div>
    {/snippet}

    {#snippet annotationIcon({ annotation })}
      {#if annotation.tone === 'error'}
        <span class='icon-[tabler--alert-triangle] size-3.5'></span>
      {:else}
        <span class='icon-[tabler--git-commit] size-3.5'></span>
      {/if}
    {/snippet}

    {#snippet annotationHover({ annotation })}
      <div class='grid gap-1.5'>
        <strong>{annotation.label}</strong>
        <Button variant='ghost' size='xs' class='justify-self-start' onclick={() => showReviewTip = !showReviewTip}>
          {m.gallery_code_workspace_review_tip()}
        </Button>
        {#if showReviewTip}
          <p>{m.gallery_code_workspace_review_tip_body()}</p>
        {/if}
      </div>
    {/snippet}
  </CodeWorkspace>
</div>
