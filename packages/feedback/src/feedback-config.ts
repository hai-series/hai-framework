import { FeedbackLimitsSchema } from '@h-ai/api-contract/feedback'
import { z } from 'zod'

/**
 * 应用标识、发送与采集容量、关系库保留期限。宿主先初始化 RelDB。
 * @example
 * ```ts
 * import { FeedbackConfigSchema } from '@h-ai/feedback'
 * const config = FeedbackConfigSchema.parse({ appId: 'orders', retention: { days: 90 } })
 * ```
 */
export const FeedbackConfigSchema = z.strictObject({
  /** 同一数据库中区分应用的稳定标识。 */
  appId: z.string().trim().min(1).max(128).refine(value => !value.includes('\0')),
  ...FeedbackLimitsSchema.shape,
  retention: z.strictObject({
    /** 按数据库时间计算的最近一次活动后的保留天数，0 表示长期保留。 */
    days: z.int().min(0).max(3650).default(0).describe('从数据库记录的最近一次活动起算的保留天数，0 表示长期保留'),
  }).prefault({}).describe('反馈、消息和附件的保留设置'),
})

/**
 * 校验通过后生效的应用标识、容量和保留策略，包含默认值。
 * @example
 * ```ts
 * import { type FeedbackConfig, FeedbackConfigSchema } from '@h-ai/feedback'
 * const config: FeedbackConfig = FeedbackConfigSchema.parse({ appId: 'orders' })
 * const retentionDays = config.retention.days
 * ```
 */
export type FeedbackConfig = z.infer<typeof FeedbackConfigSchema>

/**
 * 初始化时提交的配置。必须提供应用标识，发送、采集和保留设置可省略。
 * @example
 * ```ts
 * import type { FeedbackConfigInput } from '@h-ai/feedback'
 * const config: FeedbackConfigInput = { appId: 'orders', retention: { days: 90 } }
 * ```
 */
export type FeedbackConfigInput = z.input<typeof FeedbackConfigSchema>
