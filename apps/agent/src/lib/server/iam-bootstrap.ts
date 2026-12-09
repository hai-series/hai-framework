import { execFile } from 'node:child_process'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { CacheConfigSchema } from '@h-ai/cache'
import { core } from '@h-ai/core'
import { reldb } from '@h-ai/reldb'
import { z } from 'zod'
import { config } from './config.js'
import { value } from './data.js'

const exec = promisify(execFile)
const revisionSchema = z.object({
  success: z.literal(true),
  epoch: z.string().nullable(),
  writers: z.number().nullable(),
})

/** Compose 的 API 先引导全新 IAM 数据库，再允许 Web 和 Worker 启动。 */
export async function bootstrapIamCache() {
  if (config().runnerApi?.role !== 'api')
    return
  const cacheConfig = CacheConfigSchema.parse(core.config.get('cache'))
  const maintenance = fileURLToPath(new URL('./read-cache-maintenance.js', import.meta.resolve('@h-ai/iam')))
  const directory = await mkdtemp(join(tmpdir(), 'hai-agent-iam-'))
  try {
    const file = join(directory, 'cache.json')
    await writeFile(file, JSON.stringify(cacheConfig), { mode: 0o600 })
    const { stdout } = await exec(process.execPath, [maintenance, '--cache', file])
    const revision = revisionSchema.parse(JSON.parse(stdout))
    if (revision.writers !== null)
      return
    // 已有 IAM 数据库若丢失标记，沿用 IAM 的离线恢复操作。
    if (revision.epoch !== 'missing' || value(await reldb.schemaColumns('hai_iam_users')).length)
      throw new Error('IAM cache revision requires offline recovery')
    await exec(process.execPath, [
      maintenance,
      '--cache',
      file,
      '--apply',
      '--expect-epoch',
      'missing',
      '--writers-drained',
    ])
  }
  finally {
    await rm(directory, { recursive: true, force: true })
  }
}
