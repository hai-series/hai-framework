<script lang='ts'>
  import { FileUpload } from '@h-ai/ui'
  import * as m from '#lib/paraglide/messages.js'

  let attempts = $state(0)
</script>

<div class='grid gap-3 p-4'>
  <p>{m.design_local_upload()}</p>
  <FileUpload multiple autoUpload maxFiles={2} uploadHandler={async (file, { signal, onProgress }) => {
    const attempt = ++attempts
    onProgress(50)
    await new Promise(resolve => setTimeout(resolve, 600))
    signal.throwIfAborted()
    // 只模拟一次中断，重试时不读取或发送文件内容。
    if (attempt === 2)
      throw new Error(m.design_interrupted())
    return { response: file.name }
  }} />
  <span role='status'>{m.design_attempts()} · {attempts}</span>
</div>
