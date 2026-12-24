<!--
  @component FileUpload
  =============================================================================
  @h-ai/ui - FileUpload 组件
  =============================================================================
  文件上传组件，负责文件选择、校验、进度与列表展示

  使用 Svelte 5 Runes ($props, $state, $derived)
  使用 primitives 组件：Progress, IconButton
  =============================================================================

  @example
  ```ts
  import { mount, unmount } from 'svelte'
  import type { ComponentProps } from 'svelte'
  import { FileUpload } from '@h-ai/ui'
  const props: ComponentProps<typeof FileUpload> = { accept: '.pdf', maxFiles: 3, autoUpload: false }
  const component = mount(FileUpload, { target: document.body, props })
  await unmount(component)
  ```
-->
<script lang='ts'>
  import type { DataAttributes } from '../../../types.js'
  import type { FileUploadProps, UploadFile } from '../types.js'
  import { SvelteMap } from 'svelte/reactivity'
  import { uiM } from '../../../messages.js'
  import { errorMessage, toast, useToastFeedback } from '../../../toast.svelte.js'
  import { cn, generateId, getDataAttributes } from '../../../utils.js'
  import BareInput from '../../primitives/BareInput.svelte'
  import IconButton from '../../primitives/IconButton.svelte'
  import Progress from '../../primitives/Progress.svelte'
  import { formatSize } from './file-size.js'

  const MAX_PARALLEL_UPLOADS = 3

  const {
    accept = '*',
    maxSize = 10 * 1024 * 1024, // 10MB
    maxFiles = 1,
    multiple = false,
    disabled = false,
    uploadHandler,
    autoUpload = true,
    showList = true,
    dragDrop = true,
    class: className = '',
    onchange,
    onupload,
    onerror,
    onremove,
    ...restProps
  }: FileUploadProps & DataAttributes = $props()

  let operationError = $state('')
  const dataAttributes = $derived(getDataAttributes(restProps))
  let files = $state<UploadFile[]>([])
  let isDragging = $state(false)
  let inputElement = $state<HTMLInputElement | undefined>(undefined)
  const activeRequests = new SvelteMap<string, AbortController>()
  let destroyed = false

  const containerClass = $derived(
    cn(
      'file-upload min-w-0 max-w-full',
      disabled && 'opacity-50 pointer-events-none',
      className,
    ),
  )

  const dropzoneClass = $derived(
    cn(
      'group cursor-pointer rounded-xl border border-dashed px-4 py-6 text-center transition-colors',
      isDragging ? 'border-primary bg-primary/10' : 'border-base-content/25 bg-base-200/40 hover:border-primary hover:bg-primary/5 focus-visible:border-primary',
    ),
  )

  // 验证文件
  function validateFile(file: File): string | null {
    if (file.size > maxSize) {
      return `${uiM('file_upload_size_exceeded')} ${formatSize(maxSize)}）`
    }

    if (accept !== '*') {
      const acceptedTypes = accept.split(',').map(t => t.trim())
      const fileType = file.type
      const fileExt = `.${file.name.split('.').pop()?.toLowerCase()}`

      const isAccepted = acceptedTypes.some((type) => {
        if (type.startsWith('.')) {
          return fileExt === type.toLowerCase()
        }
        if (type.endsWith('/*')) {
          return fileType.startsWith(type.replace('/*', '/'))
        }
        return fileType === type
      })

      if (!isAccepted) {
        return uiM('file_upload_unsupported_type')
      }
    }

    return null
  }

  function abortActiveRequest(fileId: string): void {
    const current = activeRequests.get(fileId)
    if (!current) {
      return
    }

    activeRequests.delete(fileId)
    current.abort()
  }

  function abortAllActiveRequests(): void {
    for (const fileId of [
      ...activeRequests.keys(),
    ]) {
      abortActiveRequest(fileId)
    }
  }

  async function uploadPendingFiles(targetFiles: UploadFile[]): Promise<void> {
    const queue = [...targetFiles]
    const workerCount = Math.min(MAX_PARALLEL_UPLOADS, queue.length)

    await Promise.all(
      Array.from({ length: workerCount }, async () => {
        while (queue.length > 0) {
          const nextFile = queue.shift()
          if (!nextFile) {
            return
          }

          await uploadFile(nextFile)
        }
      }),
    )
  }

  $effect(() => {
    return () => {
      destroyed = true
      abortAllActiveRequests()
    }
  })

  // 添加文件
  async function addFiles(fileList: FileList | null) {
    if (!fileList)
      return

    const newFiles: UploadFile[] = []

    for (const file of Array.from(fileList)) {
      if (files.length + newFiles.length >= maxFiles) {
        const message = `${uiM('file_upload_max_files_exceeded')} ${maxFiles} ${uiM('file_upload_files_unit')}`
        toast.error(message)
        onerror?.(message)
        break
      }

      const error = validateFile(file)
      if (error) {
        toast.error(error)
        onerror?.(error)
      }

      const uploadFile: UploadFile = {
        id: generateId('file'),
        file,
        name: file.name,
        size: file.size,
        type: file.type,
        state: error ? 'error' : 'pending',
        progress: 0,
        error: error || undefined,
      }

      newFiles.push(uploadFile)
    }

    files = [
      ...files,
      ...newFiles,
    ]
    onchange?.(files)

    // 自动上传
    if (autoUpload) {
      // 使用状态数组中的代理记录，避免原始对象变更后列表仍停留在旧状态。
      const pendingIds = new Set(newFiles.filter(file => file.state === 'pending').map(file => file.id))
      await uploadPendingFiles(files.filter(file => pendingIds.has(file.id)))
    }
  }

  // 上传单个文件
  async function uploadFile(uploadFile: UploadFile) {
    // worker 持有队列快照，开始请求前需确认记录仍在组件中且未被另一批任务领取。
    if (!uploadHandler || destroyed || uploadFile.state !== 'pending' || !files.some(file => file.id === uploadFile.id)) {
      return
    }

    operationError = ''
    uploadFile.state = 'uploading'
    files = [...files]

    const controller = new AbortController()
    activeRequests.set(uploadFile.id, controller)

    try {
      const result = await uploadHandler(uploadFile.file, {
        signal: controller.signal,
        onProgress(progress) {
          if (controller.signal.aborted)
            return
          uploadFile.progress = Math.max(0, Math.min(100, Math.round(progress)))
          files = [...files]
        },
      })

      if (controller.signal.aborted) {
        return
      }

      uploadFile.state = 'success'
      uploadFile.progress = 100
      uploadFile.response = result.response ?? result.url
    }
    catch (error) {
      // 仅组件主动移除、清空或卸载时静默取消。处理器自行中止也要允许重试。
      if (controller.signal.aborted)
        return

      uploadFile.state = 'error'
      uploadFile.error = errorMessage(error, uiM('file_upload_failed'))
      operationError = uploadFile.error
      onerror?.(uploadFile.error)
      return
    }
    finally {
      if (activeRequests.get(uploadFile.id) === controller)
        activeRequests.delete(uploadFile.id)
    }

    // 对象已经写入。业务回调失败时保留上传结果，防止重试导致重复写入。
    try {
      await onupload?.(uploadFile)
    }
    catch (error) {
      if (destroyed || !files.some(file => file.id === uploadFile.id))
        return
      operationError = errorMessage(error, uiM('file_upload_callback_failed'))
      onerror?.(operationError)
    }
  }

  // 移除文件
  function removeFile(id: string) {
    const file = files.find(f => f.id === id)
    if (file) {
      files = files.filter(f => f.id !== id)
      abortActiveRequest(id)
      onremove?.(file)
      onchange?.(files)
    }
  }

  // 重试上传
  async function retryUpload(id: string) {
    const file = files.find(f => f.id === id)
    if (file && file.state === 'error' && !validateFile(file.file)) {
      file.state = 'pending'
      file.error = undefined
      file.progress = 0
      files = [...files]
      await uploadFile(file)
    }
  }

  // 拖拽处理
  function handleDragOver(e: DragEvent) {
    e.preventDefault()
    if (dragDrop) {
      isDragging = true
    }
  }

  function handleDragLeave() {
    isDragging = false
  }

  function handleDrop(e: DragEvent) {
    e.preventDefault()
    isDragging = false
    if (dragDrop) {
      addFiles(e.dataTransfer?.files || null)
    }
  }

  function handleClick() {
    inputElement?.click()
  }

  function handleChange(e: Event & { currentTarget: HTMLInputElement }) {
    addFiles(e.currentTarget.files)
    e.currentTarget.value = ''
  }

  /**
   * 手动触发上传
   * @returns 当前待上传文件的上传 Promise；组件通过错误回调报告上传失败。
   *
   * @example
   * ```ts
   * import { mount, unmount } from 'svelte'
   * import { FileUpload } from '@h-ai/ui'
   * const uploader = mount(FileUpload, { target: document.body, props: { autoUpload: false } })
   * await uploader.upload()
   * await unmount(uploader)
   * ```
   */
  export async function upload() {
    await uploadPendingFiles(files.filter(f => f.state === 'pending'))
  }

  /**
   * 清空文件列表
   * @returns 无返回值；取消本组件请求并清空文件列表。
   *
   * @example
   * ```ts
   * import { mount, unmount } from 'svelte'
   * import { FileUpload } from '@h-ai/ui'
   * const uploader = mount(FileUpload, { target: document.body, props: { autoUpload: false } })
   * uploader.clear()
   * await unmount(uploader)
   * ```
   */
  export function clear() {
    files = []
    abortAllActiveRequests()
    onchange?.(files)
  }
  useToastFeedback(() => operationError)
</script>

<div {...dataAttributes} class={containerClass} data-form-wide>
  <!-- 上传区域 -->
  <div
    class={dropzoneClass}
    role='button'
    tabindex='0'
    ondragover={handleDragOver}
    ondragleave={handleDragLeave}
    ondrop={handleDrop}
    onclick={handleClick}
    onkeydown={e => e.key === 'Enter' && handleClick()}
  >
    <BareInput
      type='file'
      name=''
      class='hidden'
      bind:inputRef={inputElement}
      {accept}
      {multiple}
      {disabled}
      onchange={handleChange}
    />

    <div class='flex min-w-0 flex-col items-center gap-3'>
      <span class='grid size-12 place-items-center rounded-2xl bg-primary/10 text-primary' aria-hidden='true'>
        <span class='icon-[tabler--cloud-upload] size-6'></span>
      </span>
      <div class='space-y-1.5 [overflow-wrap:anywhere]'>
        <div class='text-sm leading-relaxed text-base-content'>
          {#if dragDrop}
            <span>{uiM('file_upload_drag_hint')}</span>
          {/if}
          <span class='font-semibold text-base-content underline decoration-primary/70 underline-offset-4 group-hover:decoration-2'>{uiM('file_upload_click_to_select')}</span>
        </div>
        <div class='flex flex-wrap justify-center gap-x-3 gap-y-1 text-xs leading-relaxed text-base-content/80'>
          {#if accept !== '*'}
            <span>{uiM('file_upload_supported_formats')} {accept}</span>
          {/if}
          <span>{uiM('file_upload_max_size')} {formatSize(maxSize)}</span>
          {#if maxFiles > 1}
            <span>{uiM('file_upload_max_files_hint')} {maxFiles} {uiM('file_upload_files_unit')}</span>
          {/if}
        </div>
      </div>
    </div>
  </div>

  <!-- 文件列表 -->
  {#if showList && files.length > 0}
    <div class='mt-3 space-y-2'>
      {#each files as file (file.id)}
        <div class='flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-base-content/10 bg-base-100 p-3'>
          <!-- 文件图标 -->
          <span class='grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary' aria-hidden='true'>
            <span class='icon-[tabler--file] size-5'></span>
          </span>

          <!-- 文件信息 -->
          <div class='min-w-0 flex-[1_1_5rem]'>
            <div class='flex flex-wrap items-center gap-x-2 gap-y-0.5'>
              <span class='truncate text-sm font-medium' title={file.name}>{file.name}</span>
              <span class='text-xs tabular-nums text-base-content/80'>{formatSize(file.size)}</span>
            </div>

            {#if file.state === 'uploading'}
              <div class='mt-1'>
                <Progress value={file.progress} max={100} size='xs' />
                <span class='text-xs tabular-nums text-base-content/80'>{file.progress}%</span>
              </div>
            {:else if file.state === 'error'}
              <div class='text-xs text-base-content/80 mt-1'>{uiM('file_upload_failed')}</div>
            {:else if file.state === 'success'}
              <div class='mt-1 flex items-center gap-1 text-xs text-base-content/80'>
                <span class='icon-[tabler--circle-check] size-4 text-success' aria-hidden='true'></span>
                {uiM('file_upload_success')}
              </div>
            {/if}
          </div>

          <!-- 操作按钮 -->
          <div class='ml-auto flex shrink-0 items-center gap-1 pointer-coarse:[&_button]:min-h-[var(--hai-touch-target-min,44px)] pointer-coarse:[&_button]:min-w-[var(--hai-touch-target-min,44px)]'>
            {#if uploadHandler && file.state === 'error' && !validateFile(file.file)}
              <IconButton
                size='xs'
                variant='ghost'
                label={uiM('file_upload_retry')}
                onclick={() => retryUpload(file.id)}
              >
                <svg xmlns='http://www.w3.org/2000/svg' class='h-4 w-4' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
                  <path stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15' />
                </svg>
              </IconButton>
            {/if}
            <IconButton
              size='xs'
              variant='ghost'
              label={uiM('file_upload_remove')}
              onclick={() => removeFile(file.id)}
            >
              <svg xmlns='http://www.w3.org/2000/svg' class='h-4 w-4' fill='none' viewBox='0 0 24 24' stroke='currentColor'>
                <path stroke-linecap='round' stroke-linejoin='round' stroke-width='2' d='M6 18L18 6M6 6l12 12' />
              </svg>
            </IconButton>
          </div>
        </div>
      {/each}
    </div>
  {/if}
</div>
