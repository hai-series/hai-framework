/** 顺序启动、反序关闭的薄编排，不持有模块配置、依赖容器或业务服务。 */
import type { HaiError, HaiResult, ModuleRuntime, RuntimeStep } from '../core-types.js'
import { createStepBinding } from '../core-text-wasm.js'
import { HaiCommonError, HaiConfigError } from '../core-types.js'
import { i18n } from '../i18n/core-i18n-utils.js'

function failure(module: string, phase: 'start' | 'close', detail?: unknown): { success: false, error: HaiError } {
  const fields: string[] = []
  if (detail && typeof detail === 'object' && 'ext' in detail && detail.ext && typeof detail.ext === 'object' && 'fields' in detail.ext && Array.isArray(detail.ext.fields)) {
    fields.push(...detail.ext.fields.filter((field: unknown): field is string => typeof field === 'string' && /^[\w.[\]-]{1,200}$/.test(field)))
  }
  if (detail && typeof detail === 'object' && 'issues' in detail && Array.isArray(detail.issues)) {
    for (const issue of detail.issues) {
      if (issue && typeof issue === 'object' && 'path' in issue && Array.isArray(issue.path)) {
        const path = issue.path.filter((part: unknown) => typeof part === 'string' || typeof part === 'number').join('.')
        if (/^[\w.[\]-]{1,200}$/.test(path))
          fields.push(path)
      }
    }
  }
  const code = detail && typeof detail === 'object' && 'code' in detail && (typeof detail.code === 'number' || typeof detail.code === 'string')
    ? detail.code
    : undefined
  const uniqueFields = [
    ...new Set(fields),
  ]
  let message = i18n.coreM(phase === 'start'
    ? 'core_runtimeStartFailed'
    : 'core_runtimeCloseFailed', {
    params: { module },
  })
  // 仅依据结构化错误码和 Schema 路径说明原因，不猜测字段缺失，也不回显原始异常或配置值。
  if (phase === 'start' && uniqueFields.length) {
    const configMessage = code === HaiConfigError.CONFIG_ENV_VAR_MISSING.code
      ? 'core_runtimeEnvMissing'
      : code === HaiConfigError.CONFIG_VALIDATION_ERROR.code || (detail && typeof detail === 'object' && 'issues' in detail && Array.isArray(detail.issues))
        ? 'core_runtimeConfigInvalid'
        : 'core_runtimeConfigProblem'
    message = i18n.coreM(configMessage, {
      params: {
        message,
        fields: uniqueFields.join(', '),
      },
    })
  }
  // 启动边界即使只打印 message，也能看到原因、处理建议和错误码；关闭失败保留字段诊断。
  const diagnostics = [
    ...(code !== undefined
      ? [
          i18n.coreM('core_runtimeErrorCode', {
            params: { code },
          }),
        ]
      : []),
    ...(phase === 'close'
      ? uniqueFields
      : []),
  ].join(', ')
  return {
    success: false,
    error: {
      ...HaiCommonError.INIT_FAILED,
      message: diagnostics
        ? `${message} (${diagnostics})`
        : message,
      ext: {
        module,
        phase,
        ...(code !== undefined
          ? { code }
          : {}),
        ...(uniqueFields.length
          ? { fields: uniqueFields }
          : {}),
      },
    },
  }
}

/**
 * 编排宿主明确拥有的模块和业务钩子，不推断模块类型或初始化参数。
 * start/close 合并并发；启动失败反序回滚；关闭失败保留依赖和清理义务，下次 close/start 会重试。
 * @param definitions - 按真实依赖顺序声明的初始化和关闭动作。
 * @returns 不抛业务异常的生命周期控制器；仅报告安全诊断，配置失败附带原因和处理建议。
 * @example
 * ```ts
 * import { core } from '@h-ai/core'
 * const runtime = core.module.createRuntime([
 *   { name: 'application', start: () => core.ok(undefined), close: () => core.ok(undefined) },
 * ])
 * const started = await runtime.start()
 * if (started.success) await runtime.close()
 * ```
 */
export function createRuntime(definitions: readonly RuntimeStep[]): ModuleRuntime {
  const steps = definitions.map(step => ({ ...step }))
  const plan = createStepBinding()
  let starting: Promise<HaiResult<void>> | undefined
  let closing: Promise<HaiResult<void>> | undefined

  // Rust 决定先后顺序与回滚位置。宿主只调用当前回调并保留原始诊断。
  async function run(start: boolean): Promise<HaiResult<void>> {
    plan.begin_steps(start, steps.length)
    let first: ReturnType<typeof failure> | undefined
    for (;;) {
      const action = plan.step_action()
      if (action < 0)
        return first ?? { success: true, data: undefined }
      const step = steps[Math.floor(action / 3)]
      const phase = action % 3
      let enabled = true
      let error: ReturnType<typeof failure> | undefined
      try {
        if (phase === 0) {
          enabled = step.enabled?.() ?? true
        }
        else {
          const result = await (phase === 1
            ? step.start()
            : step.close())
          if (result && !result.success) {
            error = failure(step.name, phase === 1
              ? 'start'
              : 'close', result.error)
          }
        }
      }
      catch (cause) {
        error = failure(step.name, phase === 2
          ? 'close'
          : 'start', cause)
      }
      plan.step_complete(!error, enabled)
      if (error && first)
        first.error.ext = { ...first.error.ext, cleanup: error.error.ext }
      else if (error)
        first = error
    }
  }

  return {
    get isInitialized() {
      return Boolean(plan.step_ready())
    },
    async start() {
      if (closing)
        await closing
      if (plan.step_ready())
        return { success: true, data: undefined }
      starting ??= run(true).finally(() => {
        starting = undefined
      })
      return starting
    },
    close() {
      closing ??= (async () => {
        await starting
        return run(false)
      })().finally(() => {
        closing = undefined
      })
      return closing
    },
  }
}
