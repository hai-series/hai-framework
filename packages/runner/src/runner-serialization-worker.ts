import { Buffer } from 'node:buffer'
import { parentPort } from 'node:worker_threads'
import { parseWorkspaceSnapshot } from './runner-workspace.js'

/**
 * 工作线程只处理已经通过 I/O 字节上限的制品或工作区快照，避免大 JSON 阻塞执行节点的轮询线程。
 * 失败时回传 undefined，由调用方按 INVALID 处理。
 * @example 模块内部上下文
 * ```ts
 * const job: RunnerSerializationJob = { type: 'snapshot', content: '{}', budget: 1024 }
 * ```
 */
export type RunnerSerializationJob
  = | { type: 'snapshot', content: string, budget: number }
    | { type: 'artifact', bytes: Uint8Array }

/** 每类任务都在已校验的字节范围内转换；异常统一回传 undefined，不把堆栈带回主线程。 */
parentPort?.on('message', (job: RunnerSerializationJob) => {
  try {
    parentPort?.postMessage(job.type === 'artifact'
      ? Buffer.from(job.bytes.buffer, job.bytes.byteOffset, job.bytes.byteLength).toString('base64')
      : parseWorkspaceSnapshot(job.content, job.budget))
  }
  catch {
    parentPort?.postMessage(undefined)
  }
})
