import type { HaiResult } from '@h-ai/core'
import type { RunnerLaunch } from '@h-ai/runner'
import type { DocumentJobInput, DocumentJobResult } from './tools-runner-types.js'
import { Buffer } from 'node:buffer'
import { extname } from 'node:path'
import { core } from '@h-ai/core'
import { HaiToolsError } from '@h-ai/tools'
import { z } from 'zod'
import { toolsRunnerM } from './tools-runner-i18n.js'

const logger = core.logger.child({ module: 'tools', scope: 'jobs' })
const maxFileBytes = 50 * 1024 * 1024
const maxTextBytes = 256 * 1024
const maxResponseBytes = 2 * 1024 * 1024
const command = 'import subprocess,sys\np=subprocess.run(["/usr/local/bin/hai-tool"],input=sys.argv[1].encode("utf-8"))\nif p.returncode: sys.exit(1)\nsys.stdin.buffer.read(1)'
const documentOperations = z.enum([
  'documents.extract',
  'office.convert',
  'office.recalculate',
  'ocr.recognize',
])
/**
 * OCR 镜像支持的语言和组合，供工具参数和执行校验共用。
 * @example 模块内部上下文
 * ```ts
 * const ocrLanguage = z.enum(documentJobLanguages).default('eng')
 * ```
 */
export const documentJobLanguages = [
  'eng',
  'chi_sim',
  'jpn',
  'eng+chi_sim',
  'eng+jpn',
] as const
const documentLanguage = z.enum(documentJobLanguages)
const summary = z.object({
  sourceUrl: z.url(),
  title: z.string().max(2048),
  text: z.string().max(maxTextBytes),
})
const response = z.discriminatedUnion('success', [
  z.object({
    success: z.literal(true),
    data: z.object({
      text: z.string().max(maxTextBytes).optional(),
      artifact: z.object({
        name: z.string().regex(/^[a-z0-9][\w.-]{0,127}$/iu),
        bytes: z.number().int().positive().max(maxFileBytes),
      }).optional(),
      summary: summary.optional(),
    }),
  }),
  z.object({
    success: z.literal(false),
    error: z.object({
      code: z.string().regex(/^[A-Z_]{1,64}$/u),
      message: z.string().max(2048),
    }),
  }),
])

function failed(cause?: unknown) {
  return core.err(HaiToolsError.EXECUTION_FAILED, toolsRunnerM('tools_executionFailed'), cause)
}

function workerRejected(operation: string, toolCode: string, executionId: string) {
  const diagnostic = { operation, toolCode, executionId }
  logger.warn('Tool job operation rejected', diagnostic)
  if (toolCode === 'SANDBOX_UNAVAILABLE')
    return core.err(HaiToolsError.EXECUTION_FAILED, toolsRunnerM('tools_sandboxUnavailable'), diagnostic)
  if (toolCode === 'UNSUPPORTED_PROJECT')
    return core.err(HaiToolsError.VALIDATION_FAILED, toolsRunnerM('tools_previewUnsupported'), diagnostic)
  if (toolCode === 'OUTPUT_LIMIT')
    return core.err(HaiToolsError.VALIDATION_FAILED, toolsRunnerM('tools_outputLimit'), diagnostic)
  if (toolCode === 'UNSAFE_DOCUMENT')
    return core.err(HaiToolsError.VALIDATION_FAILED, toolsRunnerM('tools_unsafeDocument'), diagnostic)
  if (toolCode === 'TIMEOUT')
    return core.err(HaiToolsError.TIMEOUT, toolsRunnerM('tools_timeout'), diagnostic)
  // 输入拒绝与作业进程或输出异常使用不同错误分类。
  if ([
    'INVALID_REQUEST',
    'INVALID_INPUT',
    'INVALID_PROJECT',
    'UNSAFE_PROJECT',
  ].includes(toolCode)) {
    return core.err(HaiToolsError.VALIDATION_FAILED, toolsRunnerM('tools_validationFailed'), diagnostic)
  }
  return failed(diagnostic)
}

/**
 * 已绑定 Runner 执行的固定容器请求。输入文件和输出名由作业适配器准备。
 * @example 模块内部上下文
 * ```ts
 * function expectsFile(request: ToolJobRequest) { return request.output !== undefined }
 * ```
 */
interface ToolJobRequest {
  context: DocumentJobInput['context']
  operation: string
  parameters: Record<string, unknown>
  inputs: RunnerLaunch['inputs']
  output?: string
  proxy?: string
}

/**
 * 核对完作业响应并关闭容器后交给上层的正文或产物。上层负责持久化产物。
 * @example 模块内部上下文
 * ```ts
 * function display(result: ToolJobResult) { return 'text' in result ? result.text : result.artifact.name }
 * ```
 */
export type ToolJobResult = { text: string } | { artifact: { name: string, base64: string, mediaType?: string }, summary?: z.infer<typeof summary> }

/**
 * 在已绑定的容器中运行固定入口，核对协议并在返回前确认关闭。启动、协议和清理失败返回错误。
 * @example 模块内部上下文
 * ```ts
 * async function capture(request: ToolJobRequest) {
 *   const result = await runToolJob(request)
 *   return result.success ? result.data : undefined
 * }
 * ```
 */
export async function runToolJob({ context, operation, parameters, inputs, output, proxy }: ToolJobRequest): Promise<HaiResult<ToolJobResult>> {
  const { id, signal } = context
  const cancelled = () => core.err(HaiToolsError.CANCELLED, toolsRunnerM('tools_cancelled'), signal.reason)
  if (signal.aborted)
    return cancelled()
  try {
    const request = JSON.stringify({
      ...parameters,
      operation,
      ...(output && { output }),
    })
    if (Buffer.byteLength(request) > 64 * 1024)
      return failed()
    const started = await context.start({
      command: '/usr/bin/python3',
      args: ['-I', '-S', '-c', command, request],
      inputs,
      ...(proxy && {
        env: { HAI_TOOL_BROWSER_PROXY: proxy },
      }),
    })
    if (!started.success)
      return started
    const process = started.data
    const outcome: HaiResult<ToolJobResult> = await (async (): Promise<HaiResult<ToolJobResult>> => {
      process.stderr.resume()
      const chunks: Buffer[] = []
      let total = 0
      for await (const raw of process.stdout.iterator({ destroyOnReturn: false })) {
        signal.throwIfAborted()
        const chunk = Buffer.from(raw)
        total += chunk.length
        if (total > maxResponseBytes)
          return failed()
        chunks.push(chunk)
        if (chunk.includes(10))
          break
      }
      signal.throwIfAborted()
      const parsed = response.safeParse(JSON.parse(Buffer.concat(chunks, total).toString('utf8').trim()))
      if (!parsed.success)
        return failed()
      if (!parsed.data.success)
        return workerRejected(operation, parsed.data.error.code, id)
      const result = parsed.data.data
      if (result.text !== undefined && !output && Buffer.byteLength(result.text) <= maxTextBytes)
        return core.ok({ text: result.text })
      if (!output || result.artifact?.name !== output)
        return failed()
      const bytes = await process.artifact(output, result.artifact.bytes)
      if (!bytes.success)
        return bytes
      if (base64Size(bytes.data) !== result.artifact.bytes)
        return failed()
      return core.ok({
        artifact: { name: output, base64: bytes.data },
        summary: result.summary,
      })
    })().catch((cause: unknown) => {
      if (signal.aborted)
        return cancelled()
      logger.warn('Tool job response failed', { operation, executionId: id })
      return failed(cause)
    })
    const closed = await process.close()
    if (!closed.success) {
      // 清理错误优先，只附带首次操作错误的公开摘要。
      return outcome.success
        ? closed
        : core.err({
            ...closed.error,
            ext: {
              ...closed.error.ext,
              operationError: core.error.toPublic(outcome.error),
            },
          })
    }
    return signal.aborted
      ? cancelled()
      : outcome
  }
  catch (cause) {
    if (signal.aborted)
      return cancelled()
    logger.warn('Tool job could not complete', { operation, executionId: id })
    return failed(cause)
  }
}

function base64Size(value: string): number {
  if (!value.length || value.length > 4 * Math.ceil(maxFileBytes / 3) || value.length % 4
    || !/^[A-Za-z0-9+/]+={0,2}$/u.test(value)) {
    return 0
  }
  return Buffer.byteLength(value, 'base64')
}

/**
 * 识别由共享文档作业执行器处理的固定操作。
 * @example 模块内部上下文
 * ```ts
 * const useDocumentExecutor = isDocumentOperation('office.convert')
 * ```
 */
export function isDocumentOperation(operation: string): operation is DocumentJobInput['operation'] {
  return documentOperations.safeParse(operation).success
}

/**
 * 在已经过调用方授权的离线 Runner 环境中执行文档提取、Office 或 OCR，再由调用方发布产物。
 * @example
 * ```ts
 * import type { DocumentJobInput } from '@h-ai/tools-runner'
 * import { toolsRunner } from '@h-ai/tools-runner'
 * function extract(context: DocumentJobInput['context'], source: DocumentJobInput['source']) {
 *   return toolsRunner.runDocumentJob({ context, source, operation: 'documents.extract' })
 * }
 * ```
 */
export async function runDocumentJob({ context, operation, source, language }: DocumentJobInput): Promise<HaiResult<DocumentJobResult>> {
  if (!isDocumentOperation(operation)
    || (language !== undefined && (operation !== 'ocr.recognize' || !documentLanguage.safeParse(language).success))
    || typeof source?.name !== 'string' || typeof source.base64 !== 'string') {
    return failed()
  }
  const extension = extname(source.name).toLowerCase()
  const size = base64Size(source.base64)
  if (!/^\.[a-z0-9]{1,8}$/u.test(extension) || size < 1 || size > maxFileBytes)
    return failed()

  let output: string | undefined
  let mediaType: string | undefined
  if (operation === 'office.convert') {
    output = 'result.pdf'
    mediaType = 'application/pdf'
  }
  else if (operation === 'office.recalculate') {
    if (extension !== '.xlsx' && extension !== '.ods')
      return failed()
    output = `result${extension}`
    mediaType = extension === '.ods'
      ? 'application/vnd.oasis.opendocument.spreadsheet'
      : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  }
  const fileName = `source${extension}`
  const result = await runToolJob({
    context,
    operation,
    parameters: {
      input: fileName,
      ...(language === undefined
        ? {}
        : { language }),
    },
    inputs: { [fileName]: source.base64 },
    output,
  })
  if (!result.success)
    return result
  if ('text' in result.data)
    return core.ok(result.data)
  return mediaType
    ? core.ok({
        artifact: { ...result.data.artifact, mediaType },
      })
    : failed()
}
