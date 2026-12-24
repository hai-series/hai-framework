<!--
  @component FileList
  =============================================================================
  @h-ai/ui - FileList 组件
  =============================================================================
  文件列表展示组件

  使用 Svelte 5 Runes ($props, $state, $derived)
  =============================================================================

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { FileList } from '@h-ai/ui'
  const props: ComponentProps<typeof FileList> = { files: [{ id: 'f1', name: 'report.pdf', size: 1024, type: 'application/pdf' }], showSize: true }
  const component = mount(FileList, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { DataAttributes } from '../../../types.js'
  import type { FileItem, FileListProps } from '../types.js'
  import { getUILocale, uiM } from '../../../messages.js'
  import { toast } from '../../../toast.svelte.js'
  import { cn, getDataAttributes } from '../../../utils.js'
  import Empty from '../../compounds/Empty.svelte'
  import Modal from '../../compounds/Modal.svelte'
  import Button from '../../primitives/Button.svelte'
  import IconButton from '../../primitives/IconButton.svelte'
  import { formatSize } from './file-size.js'
  import FilePdfPreview from './FilePdfPreview.svelte'

  const {
    files = [],
    loading = false,
    showPreview = true,
    showDownload = true,
    showDelete = true,
    showSize = true,
    showDate = true,
    layout = 'list',
    class: className = '',
    ondownload,
    ondelete,
    onpreview,
    ...restProps
  }: FileListProps & DataAttributes = $props()

  const dataAttributes = $derived(getDataAttributes(restProps))
  let previewFile = $state<FileItem | null>(null)

  const containerClass = $derived(
    cn(
      'file-list min-w-0 max-w-full',
      layout === 'grid' && 'grid grid-cols-2 md:grid-cols-4 gap-4',
      layout === 'list' && 'space-y-2',
      className,
    ),
  )

  // 格式化日期
  function formatDate(date: Date | string): string {
    const d = typeof date === 'string'
      ? new Date(date)
      : date
    return d.toLocaleDateString(getUILocale(), {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  }

  // 获取文件图标
  function getFileIcon(type: string): string {
    if (type.startsWith('image/'))
      return 'icon-[tabler--photo]'
    if (type.startsWith('video/'))
      return 'icon-[tabler--video]'
    if (type.startsWith('audio/'))
      return 'icon-[tabler--music]'
    if (type.includes('pdf'))
      return 'icon-[tabler--file-type-pdf]'
    if (type.includes('word') || type.includes('document'))
      return 'icon-[tabler--file-type-doc]'
    if (type.includes('excel') || type.includes('spreadsheet'))
      return 'icon-[tabler--file-spreadsheet]'
    if (type.includes('zip') || type.includes('rar') || type.includes('archive'))
      return 'icon-[tabler--file-zip]'
    return 'icon-[tabler--file]'
  }

  // 是否可预览
  function canPreview(file: FileItem): boolean {
    return file.type.startsWith('image/') || file.type.startsWith('video/') || file.type === 'application/pdf'
  }

  function handlePreview(file: FileItem) {
    if (onpreview) {
      onpreview(file)
    }
    else if (!file.url) {
      toast.error(uiM('file_list_preview_failed'))
    }
    else {
      previewFile = file
    }
  }

  function handleDownload(file: FileItem) {
    ondownload?.(file)
  }

  function handleDelete(file: FileItem) {
    ondelete?.(file)
  }

  function closePreview() {
    previewFile = null
  }
</script>

{#if loading}
  <div {...dataAttributes} class='flex justify-center py-8'>
    <span class='loading loading-spinner loading-lg'></span>
  </div>
{:else if files.length === 0}
  <Empty icon='file' title={uiM('file_list_no_files')} />
{:else}
  <div class={containerClass}>
    {#each files as file (file.id)}
      {#if layout === 'grid'}
        <!-- 网格布局 -->
        <div class='card min-w-0 overflow-hidden border border-base-content/10 bg-base-100'>
          {#if file.type.startsWith('image/') && file.url}
            <figure class='aspect-square bg-base-200/60'>
              <img src={file.url} alt={file.name} class='object-cover w-full h-full' />
            </figure>
          {:else}
            <figure class='aspect-square bg-base-200/60 flex items-center justify-center'>
              <span class='size-10 text-primary {getFileIcon(file.type)}' aria-hidden='true'></span>
            </figure>
          {/if}
          <div class='card-body p-3'>
            <h3 class='truncate text-sm font-medium' title={file.name}>{file.name}</h3>
            {#if showSize}
              <p class='text-xs tabular-nums text-base-content/80'>{formatSize(file.size)}</p>
            {/if}
            <div class='card-actions mt-1 justify-end gap-1 pointer-coarse:[&_button]:min-h-[var(--hai-touch-target-min,44px)] pointer-coarse:[&_button]:min-w-[var(--hai-touch-target-min,44px)]'>
              {#if showPreview && canPreview(file)}
                <Button variant='ghost' size='xs' onclick={() => handlePreview(file)}>
                  {uiM('file_list_preview')}
                </Button>
              {/if}
              {#if showDownload}
                <Button variant='ghost' size='xs' onclick={() => handleDownload(file)}>
                  {uiM('file_list_download')}
                </Button>
              {/if}
              {#if showDelete}
                <Button variant='ghost' size='xs' class='text-error' onclick={() => handleDelete(file)}>
                  {uiM('file_list_delete')}
                </Button>
              {/if}
            </div>
          </div>
        </div>
      {:else}
        <!-- 列表布局 -->
        <div class='flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-base-content/10 bg-base-100 p-3 transition-colors hover:border-base-content/20'>
          <!-- 文件图标/缩略图 -->
          <div class='grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg bg-primary/10 text-primary'>
            {#if file.type.startsWith('image/') && file.url}
              <img src={file.url} alt={file.name} class='w-full h-full object-cover rounded' />
            {:else}
              <span class='size-6 {getFileIcon(file.type)}' aria-hidden='true'></span>
            {/if}
          </div>

          <!-- 文件信息 -->
          <div class='min-w-0 flex-[1_1_5rem]'>
            <h3 class='truncate text-sm font-medium' title={file.name}>{file.name}</h3>
            <div class='mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs tabular-nums text-base-content/80'>
              {#if showSize}
                <span>{formatSize(file.size)}</span>
              {/if}
              {#if showDate && file.updatedAt}
                <span>{formatDate(file.updatedAt)}</span>
              {/if}
            </div>
          </div>

          <!-- 操作按钮 -->
          <div class='ml-auto flex shrink-0 items-center gap-1 pointer-coarse:[&_button]:min-h-[var(--hai-touch-target-min,44px)] pointer-coarse:[&_button]:min-w-[var(--hai-touch-target-min,44px)]'>
            {#if showPreview && canPreview(file)}
              <IconButton
                variant='ghost'
                size='sm'
                onclick={() => handlePreview(file)}
                ariaLabel={uiM('file_list_preview')}
              >
                <svg xmlns='http://www.w3.org/2000/svg' class='h-4 w-4' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
                  <path stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M15 12a3 3 0 11-6 0 3 3 0 016 0z' />
                  <path stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z' />
                </svg>
              </IconButton>
            {/if}
            {#if showDownload}
              <IconButton
                variant='ghost'
                size='sm'
                onclick={() => handleDownload(file)}
                ariaLabel={uiM('file_list_download')}
              >
                <svg xmlns='http://www.w3.org/2000/svg' class='h-4 w-4' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
                  <path stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4' />
                </svg>
              </IconButton>
            {/if}
            {#if showDelete}
              <IconButton
                variant='ghost'
                size='sm'
                class='text-error'
                onclick={() => handleDelete(file)}
                ariaLabel={uiM('file_list_delete')}
              >
                <svg xmlns='http://www.w3.org/2000/svg' class='h-4 w-4' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
                  <path stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16' />
                </svg>
              </IconButton>
            {/if}
          </div>
        </div>
      {/if}
    {/each}
  </div>
{/if}

<!-- 预览模态框 -->
{#if previewFile}
  <Modal open title={previewFile.name} size='4xl' onclose={closePreview}>
    {#if previewFile.type.startsWith('image/')}
      <img src={previewFile.url} alt={previewFile.name} class='max-w-full max-h-[70vh] mx-auto' />
    {:else if previewFile.type.startsWith('video/')}
      <video src={previewFile.url} controls class='max-w-full max-h-[70vh] mx-auto'>
        <track kind='captions' />
      </video>
    {:else if previewFile.type === 'application/pdf' && previewFile.url}
      <FilePdfPreview url={previewFile.url} />
    {/if}
  </Modal>
{/if}
