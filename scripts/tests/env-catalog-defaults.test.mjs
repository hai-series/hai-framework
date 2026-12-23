/** 环境示例的默认值必须匹配消费者公开 schema，而不是复用子 schema 的独立默认值。 */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { AIConfigSchema, KnowledgeConfigSchema } from '@h-ai/ai'
import { core } from '@h-ai/core'
import { ChunkOptionsSchema } from '@h-ai/datapipe'
import { IamConfigSchema } from '@h-ai/iam'
import { KitConfigSchema } from '@h-ai/kit'
import { ServConfigSchema } from '@h-ai/serv'
import { it, vi } from 'vitest'

it('企业站使用公开配置时只填模型密钥即可解析，私有服务地址仍优先', async () => {
  const app = new URL('../../apps/corporate-website/', import.meta.url)
  const defaults = core.config.parseEnv(await readFile(new URL('.env', app), 'utf8'))
  const yaml = fileURLToPath(new URL('config/_ai.yml', app))
  try {
    // 仅使用公共文件和本用例的输入，避免本机环境遮住空地址。
    for (const name of new Set([
      ...Object.keys(process.env),
      ...Object.keys(defaults),
    ])) {
      if (name === 'HAI_AI' || name.startsWith('HAI_AI_'))
        vi.stubEnv(name, defaults[name])
    }
    vi.stubEnv('HAI_AI_LLM_APIKEY', 'fixture-only')
    const basic = core.config.load('ai', yaml, AIConfigSchema)
    assert.ok(basic.success)
    assert.equal(basic.data.llm.baseUrl, 'https://api.openai.com/v1')

    vi.stubEnv('HAI_AI_LLM_BASEURL', 'https://model.example.com/v1')
    const custom = core.config.load('ai', yaml, AIConfigSchema)
    assert.ok(custom.success)
    assert.equal(custom.data.llm.baseUrl, 'https://model.example.com/v1')
  }
  finally {
    core.config.clear('ai')
    vi.unstubAllEnvs()
  }
})

it('知识库分块采用 AI 父级默认值，环境目录与实际解析一致', async () => {
  const catalog = JSON.parse(await readFile(new URL('../../packages/cli/src/commands/cli-config-catalog.json', import.meta.url), 'utf8'))
  const standalone = ChunkOptionsSchema.parse({ mode: 'paragraph' })
  const consumed = KnowledgeConfigSchema.parse({}).chunkOptions
  assert.equal(standalone.overlap, 0)
  assert.equal(consumed.overlap, 200)
  for (const field of ['mode', 'maxSize', 'overlap']) {
    const variable = `HAI_AI_KNOWLEDGE_CHUNKOPTIONS_${field.toUpperCase()}`
    assert.equal(catalog.find(entry => entry.name === variable)?.value, String(consumed[field]), variable)
  }
})

it('数组索引示例不把第零项的默认值复制到每个实际索引', async () => {
  const catalog = JSON.parse(await readFile(new URL('../../packages/cli/src/commands/cli-config-catalog.json', import.meta.url), 'utf8'))
  assert.equal(catalog.find(entry => entry.name === 'HAI_SERV_CORS_ALLOWEDHEADERS_1')?.value, 'Content-Type')
  assert.equal(catalog.find(entry => entry.name === 'HAI_SERV_CORS_ALLOWEDHEADERS_2')?.value, 'X-Client-Id')
})

it('请求策略目录保留真实默认值和复用的访问条件说明', async () => {
  const catalog = JSON.parse(await readFile(new URL('../../packages/cli/src/commands/cli-config-catalog.json', import.meta.url), 'utf8'))
  const serv = ServConfigSchema.parse({})
  const kit = KitConfigSchema.parse({})
  const iam = IamConfigSchema.parse({})
  for (const [name, value] of [
    ['HAI_SERV_HTTP_ACCESS', serv.http.access],
    ['HAI_SERV_HTTP_RATELIMIT', serv.http.rateLimit],
    ['HAI_SERV_HTTP_TRUSTEDPROXIES', serv.http.trustedProxies],
    ['HAI_KIT_HTTP_ACCESS', kit.http.access],
    ['HAI_KIT_HTTP_RATELIMIT', kit.http.rateLimit],
    ['HAI_KIT_HTTP_TRUSTEDPROXIES', kit.http.trustedProxies],
    ['HAI_IAM_REGISTER_DEFAULTACCOUNTSTATUS', iam.register.defaultAccountStatus],
  ]) {
    assert.equal(catalog.find(entry => entry.name === name)?.value, String(value), name)
  }
  for (const module of ['SERV', 'KIT']) {
    assert.equal(catalog.find(entry => entry.name === `HAI_${module}_HTTP_RATELIMIT`)?.constraint, 'false 或 JSON 对象；整体覆盖时替换该节点')
  }
  assert.match(catalog.find(entry => entry.name === 'HAI_IAM_LOGINACCESS_ALLOWIPS_0')?.description ?? '', /IP|地址/)
  assert.match(catalog.find(entry => entry.name === 'HAI_SERV_HTTP_ACCESS_RULES_0_WINDOWS_0_END')?.description ?? '', /结束/)
  assert.equal(catalog.some(entry => entry.name === 'HAI_IAM_REGISTER_DEFAULTENABLED'), false)
})
