/** 真实生成项目的环境覆盖文件必须与当前 Core Schema 一致。 */
import { spawnSync } from 'node:child_process'
import { copyFile, mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { parseEnv } from 'node:util'
import { core, CoreConfigSchema } from '@h-ai/core'
import { crypto } from '@h-ai/crypto'
import { StorageConfigSchema } from '@h-ai/storage'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createProject } from '../src/commands/cli-create.js'
import { loadConfigText } from './helpers/config.js'

const roots: string[] = []

afterEach(async () => {
  vi.unstubAllEnvs()
  for (const root of roots.splice(0)) {
    if (path.dirname(root) !== path.resolve(tmpdir()) || !path.basename(root).startsWith('hai-cli-env-output-'))
      throw new Error('Unexpected environment fixture cleanup path')
    await rm(root, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 100,
    })
  }
})

/** 创建本轮独享目录，不安装依赖或初始化 Git。 */
async function fixture(): Promise<string> {
  const root = await mkdtemp(path.join(tmpdir(), 'hai-cli-env-output-'))
  roots.push(root)
  return root
}

/** 将真实输出交给 Core YAML 插值与严格 Schema，验证仍有消费的字段。 */
async function expectProfiles(envRoot: string, configRoot: string): Promise<void> {
  const yaml = await readFile(path.join(configRoot, 'config/_core.yml'), 'utf8')
  for (const [mode, environment, level] of [
    ['dev', 'development', 'debug'],
    ['test', 'test', 'warn'],
    ['prod', 'production', 'info'],
  ]) {
    const text = await readFile(path.join(envRoot, `.env.${mode}`), 'utf8')
    const values = parseEnv(text)
    expect(text).not.toContain('HAI_CORE_DEBUG')
    expect(values).toMatchObject({ HAI_CORE_ENV: environment, HAI_CORE_LOGGING_LEVEL: level })
    expect(values.HAI_E2E).toBe(mode === 'test'
      ? '1'
      : undefined)
    for (const [key, value] of Object.entries(values))
      vi.stubEnv(key, value)
    const config = CoreConfigSchema.parse(loadConfigText('core', yaml))
    expect(config.telemetry).toMatchObject({ enabled: false, protocol: 'http/protobuf', sampleRatio: 1 })
    expect(config.env).toBe(environment)
    expect(config.logging?.level).toBe(level)
    expect(config).not.toHaveProperty('debug')
  }
}

describe('generated environment profiles', () => {
  it.each(['admin', 'h5', 'api', 'fullstack'] as const)('%s 克隆公共开发与测试文件后可读取独立密钥环，生产密钥只在私有文件', async (appType) => {
    const root = await fixture()
    const name = `public-ring-${appType}`
    await createProject({
      cwd: root,
      name,
      appType,
      features: ['crypto', 'iam', 'db', 'cache'],
      defaults: true,
      install: false,
      git: false,
      deploy: false,
      frontends: ['web'],
      packageManager: 'pnpm',
    })
    const envRoot = appType === 'api'
      ? path.join(root, name, 'apps', `${name}-serv`)
      : path.join(root, name)
    // 传输密钥和凭证库密钥用途不同。后者由部署者持久化，生成项目不得自动填入密钥。
    const service = appType === 'fullstack'
      ? path.join(root, name, 'packages', `${name}-serv`)
      : envRoot
    vi.stubEnv('HAI_CREDENTIAL_ACTIVEKEYID', undefined)
    vi.stubEnv('HAI_CREDENTIAL_KEYS', undefined)
    const ring = loadConfigText('credential', await readFile(path.join(service, 'config/_credential.yml'), 'utf8'))
    expect(ring).toEqual({ activeKeyId: 'v1', keys: {} })
    const skill = await readFile(path.join(root, name, '.agents/skills/hai-credential/SKILL.md'), 'utf8')
    expect(skill).toContain('credential.list(')
    expect(skill).toContain('HAI_CREDENTIAL_KEYS')
    const readme = await readFile(path.join(root, name, 'README.md'), 'utf8')
    expect(readme).toContain('.agents/skills/hai-credential/SKILL.md')
    expect(readme).toContain('HAI_CREDENTIAL_KEYS')
    expect(readme).toContain('key_id')
    const clone = path.join(root, 'public-clone')
    await mkdir(clone)
    for (const file of [
      '.env',
      '.env.dev',
      '.env.test',
      '.env.prod',
    ]) {
      const filePath = path.join(envRoot, file)
      expect(parseEnv(await readFile(filePath, 'utf8')).HAI_CREDENTIAL_KEYS).toBeUndefined()
      await copyFile(filePath, path.join(clone, file))
    }
    vi.stubEnv('HAI_CRYPTO_TRANSPORT_SERVERKEYRING', undefined)
    const rings: string[] = []
    for (const mode of ['dev', 'test']) {
      const loaded = core.config.loadEnvFiles({ mode, envDir: clone })
      expect(loaded.success).toBe(true)
      if (!loaded.success)
        return
      const serialized = loaded.data.HAI_CRYPTO_TRANSPORT_SERVERKEYRING
      expect(serialized).toBeTruthy()
      expect(crypto.transport.parseServerKeyRing(serialized).success).toBe(true)
      rings.push(serialized!)
    }
    expect(parseEnv(await readFile(path.join(clone, '.env.test'), 'utf8')).HAI_DB_DATABASE).toBe('./data/test/app.db')
    const publicProduction = parseEnv(await readFile(path.join(clone, '.env.prod'), 'utf8'))
    if (appType === 'admin' || appType === 'h5') {
      const example = await readFile(path.join(envRoot, '.env.example'), 'utf8')
      for (const flag of ['HAI_E2E', 'HAI_E2E_MOCK']) {
        expect(example.split('\n').filter(line => line.startsWith(`# ${flag}=`))).toHaveLength(1)
        expect(parseEnv(example)).not.toHaveProperty(flag)
        expect(publicProduction).not.toHaveProperty(flag)
      }
    }
    expect(publicProduction.HAI_CRYPTO_TRANSPORT_SERVERKEYRING).toBeUndefined()
    const privateProduction = parseEnv(await readFile(path.join(envRoot, '.env.prod.local'), 'utf8'))
    const production = privateProduction.HAI_CRYPTO_TRANSPORT_SERVERKEYRING
    expect(crypto.transport.parseServerKeyRing(production).success).toBe(true)
    expect(new Set([...rings, production]).size).toBe(3)
  })

  it.each(['website', 'api', 'fullstack'] as const)('%s 的 dev/test/prod 文件不再生成无消费的 DEBUG', async (appType) => {
    const root = await fixture()
    const name = `env-${appType}`
    await createProject({
      cwd: root,
      name,
      appType,
      defaults: true,
      install: false,
      git: false,
      deploy: false,
      frontends: ['web'],
      packageManager: 'pnpm',
    })
    const project = path.join(root, name)
    const service = appType === 'api'
      ? path.join(project, 'apps', `${name}-serv`)
      : appType === 'fullstack'
        ? path.join(project, 'packages', `${name}-serv`)
        : project
    await expectProfiles(appType === 'api'
      ? service
      : project, service)
  })
})

describe.skipIf(process.env.HAI_CLI_RUN_ENV_OUTPUT_GATES !== '1')('built environment output gates', () => {
  it.each(['website', 'api', 'fullstack'] as const)('%s 真实输出包含 ACP 配置、环境变量和可读取的接入指南', async (appType) => {
    const root = await fixture()
    const name = `ai-${appType}`
    const created = spawnSync(process.execPath, [
      path.resolve('dist/index.js'),
      '--cwd',
      root,
      'create',
      name,
      '--type',
      appType,
      '--defaults',
      '--no-install',
      '--no-git',
      '--no-deploy',
    ], { encoding: 'utf8', windowsHide: true, timeout: 30_000 })
    expect(created.error).toBeUndefined()
    expect(created.status, created.stderr).toBe(0)
    const project = path.join(root, name)
    const service = appType === 'api'
      ? path.join(project, 'apps', `${name}-serv`)
      : appType === 'fullstack'
        ? path.join(project, 'packages', `${name}-serv`)
        : project
    const config = await readFile(path.join(service, 'config/_ai.yml'), 'utf8')
    expect(config).toContain('# acp:')
    expect(config).toContain('HAI_AI_ACP_AGENTS_0_MODELIDS_0:coding')
    expect(config).toContain('id: coding')
    expect(config).toContain('HAI_AI_LLM_MODELS_2_PROTOCOL:responses')
    expect(config).toContain('HAI_AI_ACP_WORKSPACES_0_REPOSITORIES_0_MAINBRANCH:trunk')
    // 默认工程不接入 AI；按生成 README 的约定去掉一层外层注释后，配置才进入加载结果。
    expect(loadConfigText('ai', config)).toBeNull()
    const enabledConfig = loadConfigText<{ llm: { model: string, protocol: string }, acp?: unknown }>('ai', config.replace(/^# /gm, ''))
    expect(enabledConfig.llm).toMatchObject({ model: 'gpt-4o-mini', protocol: 'chat' })
    expect(enabledConfig.acp).toBeUndefined()
    const env = await readFile(path.join(appType === 'api'
      ? service
      : project, '.env.example'), 'utf8')
    const readme = await readFile(path.join(project, 'README.md'), 'utf8')
    expect(readme).toContain('OTEL_EXPORTER_OTLP_ENDPOINT')
    expect(env).toContain('HAI_CORE_TELEMETRY_ENABLED')
    expect(env).toContain('HAI_CORE_TRACING_PROPAGATEHEADERS_0_HEADER')
    expect(env).toContain('HAI_AI_ACP_AGENTS_0_ID')
    expect(env).toContain('HAI_AI_ACP_WORKSPACES_0_ID')
    expect(env).toContain('HAI_AI_LLM_MODELS_0_CAPABILITIES_CONTEXTWINDOW')
    for (const guide of ['acp.md', 'resources.md']) {
      const text = await readFile(path.join(project, '.agents/skills/hai-ai', guide), 'utf8')
      expect(text).toContain('ai.')
    }
  })

  it('fresh CLI Node 入口生成的 API 环境文件及 S3 前缀和分片选项可由 Core 消费', async () => {
    const root = await fixture()
    const created = spawnSync(process.execPath, [
      path.resolve('dist/index.js'),
      '--cwd',
      root,
      'create',
      'env-binary',
      '--type',
      'api',
      '--defaults',
      '--no-install',
      '--no-git',
      '--no-deploy',
    ], { encoding: 'utf8', windowsHide: true, timeout: 30_000 })
    expect(created.error).toBeUndefined()
    expect(created.status, created.stderr).toBe(0)
    const service = path.join(root, 'env-binary/apps/env-binary-serv')
    await expectProfiles(service, service)
    const storagePath = path.join(service, 'config/_storage.yml')
    const storageYaml = await readFile(storagePath, 'utf8')
    expect(storageYaml).toContain('# prefix: "$' + '{HAI_STORAGE_PREFIX:}"')
    expect(storageYaml).toContain('partSizeBytes: $' + '{HAI_STORAGE_MULTIPART_PARTSIZEBYTES:5242880}')
    const example = await readFile(path.join(service, '.env.example'), 'utf8')
    expect(example).toMatch(/^# HAI_STORAGE_PREFIX=/m)
    expect(example).toMatch(/^HAI_STORAGE_MULTIPART_PARTSIZEBYTES='5242880'$/m)
    expect(example).toMatch(/^HAI_STORAGE_MULTIPART_QUEUESIZE='2'$/m)
    vi.stubEnv('HAI_STORAGE_TYPE', 's3')
    vi.stubEnv('HAI_STORAGE_BUCKET', 'prefix-test')
    vi.stubEnv('HAI_STORAGE_ACCESSKEYID', 'test-key')
    vi.stubEnv('HAI_STORAGE_SECRETACCESSKEY', 'test-secret')
    vi.stubEnv('HAI_STORAGE_PREFIX', 'my-app/uploads')
    vi.stubEnv('HAI_STORAGE_MULTIPART_PARTSIZEBYTES', '8388608')
    vi.stubEnv('HAI_STORAGE_MULTIPART_QUEUESIZE', '3')
    try {
      const config = core.config.load('storage', storagePath, StorageConfigSchema)
      expect(config).toMatchObject({
        success: true,
        data: {
          type: 's3',
          prefix: 'my-app/uploads',
          multipart: { partSizeBytes: 8388608, queueSize: 3 },
        },
      })
    }
    finally {
      core.config.clear('storage')
    }
  })
})
