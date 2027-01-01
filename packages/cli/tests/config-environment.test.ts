import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseEnv } from 'node:util'
import { CacheConfigSchema } from '@h-ai/cache'
import { core } from '@h-ai/core'
import { deploy } from '@h-ai/deploy'
import { IamConfigSchema } from '@h-ai/iam'
import { AlipayConfigSchema, WechatPayConfigSchema } from '@h-ai/payment'
import { ReldbConfigSchema } from '@h-ai/reldb'
import { StorageConfigSchema } from '@h-ai/storage'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { parse } from 'yaml'
import { configEnvironmentVariables, documentConfig, moduleEnvironmentVariables, parameterizeConfig, renderEnvironment } from '../src/commands/cli-config-environment.js'
import { generateConfigFile, generateEnvExample, runtimeEnvironmentVariables } from '../src/commands/cli-config-templates.js'
import { loadConfigText } from './helpers/config.js'

afterEach(() => vi.unstubAllEnvs())

describe('environment configuration', () => {
  it('生成的 Audit 配置省略留存策略，环境示例仍可显式开启保护', () => {
    const config = generateConfigFile('audit')
    expect(parse(config)).not.toHaveProperty('retention')
    expect(configEnvironmentVariables('audit', config)).toContainEqual(expect.objectContaining({
      name: 'HAI_AUDIT_RETENTION_ENABLED',
      optional: true,
    }))
  })

  it.each(['unset', 'yaml', 'environment'])('禁用 LDAP 后再次构建的配置仍有效，并保留已有连接：%s', (source) => {
    const directory = mkdtempSync(join(tmpdir(), 'hai-optional-ldap-'))
    try {
      mkdirSync(join(directory, 'config'))
      const path = join(directory, 'config/_iam.yml')
      const connection = {
        url: 'ldaps://directory.example.test:636',
        kind: 'ldap',
        label: 'Staff',
        credentialRef: 'staff-bind',
        searchBase: 'ou=users,dc=example,dc=test',
      }
      writeFileSync(path, source === 'yaml'
        ? `externalProviders: ${JSON.stringify({ staff: connection })}\n`
        : generateConfigFile('iam'))
      writeFileSync(join(directory, '.env.test'), '')
      const environment = deploy.loadDeploymentEnvironment({ environment: 'test', envDir: directory })
      expect(environment.success).toBe(true)
      if (!environment.success)
        throw new Error(environment.error.message)
      if (source === 'environment') {
        const enabled = deploy.saveMiddlewareEnvironment(environment.data, {
          appDir: directory,
          requirement: {
            service: 'ldap',
            backend: 'disabled',
            source: 'iam',
            configName: 'iam',
            configPath: ['externalProviders', 'staff'],
            envPrefix: 'HAI_IAM_EXTERNALPROVIDERS_STAFF',
            config: {},
          },
          backend: 'ldap',
          configuration: connection,
        })
        expect(enabled.success).toBe(true)
      }
      const saved = deploy.saveMiddlewareEnvironment(environment.data, {
        appDir: directory,
        requirement: {
          service: 'ldap',
          backend: 'disabled',
          source: 'iam',
          configName: 'iam',
          configPath: ['externalProviders', 'staff'],
          envPrefix: 'HAI_IAM_EXTERNALPROVIDERS_STAFF',
          config: source === 'unset'
            ? {}
            : connection,
        },
        backend: 'disabled',
        configuration: {},
      })
      expect(saved.success).toBe(true)
      const reloaded = deploy.loadDeploymentEnvironment({ environment: 'test', envDir: directory })
      expect(reloaded.success).toBe(true)
      if (!reloaded.success)
        throw new Error(reloaded.error.message)
      // 下一轮镜像会打包保存后的 YAML，再由运行时细项解析和模块 Schema 校验。
      const resolved = core.config.resolve({
        name: 'iam',
        value: parse(readFileSync(path, 'utf8')),
        schema: IamConfigSchema,
        environment: reloaded.data.values,
      })
      expect(resolved.success).toBe(true)
      if (!resolved.success)
        throw new Error(resolved.error.message)
      const result = IamConfigSchema.parse(resolved.data)
      expect(result.externalProviders.staff).toEqual(source === 'unset'
        ? undefined
        : expect.objectContaining({ ...connection, enabled: false }))
    }
    finally {
      // directory 由本用例 mkdtempSync 返回，仅删除本用例拥有的临时工程。
      rmSync(directory, { recursive: true, force: true })
    }
  })
  it('生成字段说明和环境占位符时保持行内数组格式', async () => {
    const source = await readFile(new URL('../../../apps/ai-playground/config/_ai.yml', import.meta.url), 'utf8')
    const documented = documentConfig('ai', source)
    expect(documented).toBe(source)
    const parameterized = parameterizeConfig('ai', 'audio:\n  models:\n    - id: voice\n      provider: mimo\n      operations: [transcribe]\n')
    expect(parameterized).toContain('HAI_AI_AUDIO_MODELS_0_PROVIDER')
    expect(parameterized).toContain('operations: [transcribe]')
    expect(parameterizeConfig('ai', parameterized)).toBe(parameterized)
  })

  it.each([
    'agreements:\n  userAgreementMarkdown: |\n    # 说明：协议正文不能删除\n    请阅读并同意。\n',
    'ui:\n  title: "Orders # 说明：这是标题内容"\n',
  ])('更新字段说明时保留正文中的同名文字', (original) => {
    const documented = documentConfig('iam', original)
    expect(loadConfigText('iam', documented)).toEqual(loadConfigText('iam', original))
    expect(documentConfig('iam', documented)).toBe(documented)
  })
  it.each(['iam', 'reach'].flatMap(module => ['LF', 'CRLF'].map(newline => ({ module, newline }))))('真实应用 $module 配置在 $newline 换行下可重复更新，数组与段尾注释不累加', async ({ module, newline }) => {
    const source = await readFile(new URL(`../../../apps/admin-console/config/_${module}.yml`, import.meta.url), 'utf8')
    const original = source.replaceAll('\r\n', '\n').replaceAll('\n', newline === 'CRLF'
      ? '\r\n'
      : '\n')
    const first = documentConfig(module, original)
    expect(loadConfigText(module, first)).toEqual(loadConfigText(module, original))
    expect(documentConfig(module, first)).toBe(first)
    expect(first).not.toMatch(/- # 用途：/)
  })
  it('字段文档生成保留标量、数组、正文和已有注释，且重复执行不累加', () => {
    const original = '# 业务保留的说明\nregister:\n  enabled: false\n  defaultAccountStatus: active\nloginAccess:\n  allowIps: [127.0.0.1]\nagreements:\n  userAgreementMarkdown: |\n    # 正文标题\n    用户协议正文。\n'
    const documented = documentConfig('iam', original)
    expect(loadConfigText('iam', documented)).toEqual(loadConfigText('iam', original))
    expect(documented).toContain('# 业务保留的说明')
    expect(documented).toContain('自助注册')
    expect(documentConfig('iam', documented)).toBe(documented)
  })
  it('支付宝 H5 returnUrl 经生成 YAML 和真实环境插值后由渠道 Schema 校验', () => {
    const generated = generateConfigFile('payment')
    const alipayExample = generated.match(/^# alipay:[^\n]*\n(?:# {3}.*\n)+/m)?.[0]
    if (!alipayExample)
      throw new Error('Missing Alipay configuration example')
    // 示例渠道默认注释关闭；用户启用后由真实参数化入口生成对应环境引用。
    const yaml = parameterizeConfig('payment', alipayExample.replace(/^# ?/gm, ''))
    expect(yaml).toContain('HAI_PAYMENT_ALIPAY_RETURNURL')
    vi.stubEnv('HAI_PAYMENT_ALIPAY_APPID', 'test-app')
    vi.stubEnv('HAI_PAYMENT_ALIPAY_SELLERID', 'test-seller')
    vi.stubEnv('HAI_PAYMENT_ALIPAY_PRIVATEKEY', 'test-private-key')
    vi.stubEnv('HAI_PAYMENT_ALIPAY_ALIPAYPUBLICKEY', 'test-public-key')
    vi.stubEnv('HAI_PAYMENT_ALIPAY_RETURNURL', 'https://shop.example/payment/return')
    const config = loadConfigText<{ alipay: unknown }>('payment', yaml)
    expect(AlipayConfigSchema.parse(config.alipay).returnUrl).toBe('https://shop.example/payment/return')
    vi.stubEnv('HAI_PAYMENT_ALIPAY_RETURNURL', 'http://shop.example/payment/return')
    expect(AlipayConfigSchema.safeParse(loadConfigText<{ alipay: unknown }>('payment', yaml).alipay).success).toBe(false)
  })
  it('生成的微信支付配置从环境读取 APIv3 密钥并执行渠道校验', () => {
    const generated = generateConfigFile('payment')
    const example = generated.match(/^# wechat:[^\n]*\n(?:# {3}.*\n)+/m)?.[0]
    if (!example)
      throw new Error('Missing WeChat payment configuration example')

    const yaml = parameterizeConfig('payment', example.replace(/^# ?/gm, ''))
    expect(yaml).toContain('HAI_PAYMENT_WECHAT_APIV3KEY')
    vi.stubEnv('HAI_PAYMENT_WECHAT_MCHID', 'test-merchant')
    vi.stubEnv('HAI_PAYMENT_WECHAT_APPID', 'test-app')
    vi.stubEnv('HAI_PAYMENT_WECHAT_SERIALNO', 'test-serial')
    vi.stubEnv('HAI_PAYMENT_WECHAT_PRIVATEKEY', 'test-merchant-key')
    vi.stubEnv('HAI_PAYMENT_WECHAT_PLATFORMKEYS', '{"PUB_KEY_ID_TEST":"test-platform-key"}')

    const key = 'A'.repeat(32)
    vi.stubEnv('HAI_PAYMENT_WECHAT_APIV3KEY', key)
    expect(WechatPayConfigSchema.parse(loadConfigText<{ wechat: unknown }>('payment', yaml).wechat).apiV3Key).toBe(key)

    vi.stubEnv('HAI_PAYMENT_WECHAT_APIV3KEY', key.slice(1))
    expect(WechatPayConfigSchema.safeParse(loadConfigText<{ wechat: unknown }>('payment', yaml).wechat).success).toBe(false)
  })
  it('服务端密钥环仅出现在实际服务端入口，不能随客户端 crypto 配置推荐', () => {
    expect(moduleEnvironmentVariables('crypto').some(variable => variable.name === 'HAI_CRYPTO_TRANSPORT_SERVERKEYRING')).toBe(false)
    expect(runtimeEnvironmentVariables('const ring = process.env.HAI_CRYPTO_TRANSPORT_SERVERKEYRING')).toMatchObject([
      { name: 'HAI_CRYPTO_TRANSPORT_SERVERKEYRING' },
    ])
  })
  it('共享状态判断只展开实际传入的进程环境，合并显式读取并排除 Vite 内置值', () => {
    const source = 'core.module.requiresSharedState( process.env ) && process.env.NODE_ENV && import.meta.env.PROD'
    expect(runtimeEnvironmentVariables(source).map(entry => entry.name)).toEqual([
      'NODE_ENV',
      'HAI_CORE_ENV',
      'HAI_E2E',
      'HAI_E2E_MOCK',
    ])
    expect(runtimeEnvironmentVariables('core.module.requiresSharedState(settings)')).toEqual([])
  })
  it('同一份数据库 YAML 仅通过环境变量即可切换三种 Provider，并拒绝非法类型/端口', () => {
    const yaml = generateConfigFile('db')
    expect(yaml).toContain('type: $' + '{HAI_DB_TYPE:sqlite}')
    expect(ReldbConfigSchema.parse(loadConfigText('db', yaml)).type).toBe('sqlite')
    for (const type of ['postgresql', 'mysql']) {
      vi.stubEnv('HAI_DB_TYPE', type)
      vi.stubEnv('HAI_DB_DATABASE', 'business')
      vi.stubEnv('HAI_DB_HOST', 'db.internal')
      vi.stubEnv('HAI_DB_PORT', type === 'mysql'
        ? '3306'
        : '5432')
      expect(ReldbConfigSchema.parse(loadConfigText('db', yaml))).toMatchObject({ type, host: 'db.internal', database: 'business' })
    }
    vi.stubEnv('HAI_DB_PORT', '70000')
    expect(ReldbConfigSchema.safeParse(loadConfigText('db', yaml)).success).toBe(false)
    vi.stubEnv('HAI_DB_TYPE', 'unsupported')
    expect(ReldbConfigSchema.safeParse(loadConfigText('db', yaml)).success).toBe(false)
  })

  it('缓存和存储的 Provider 连接字段无需改 YAML 即可由环境选择', () => {
    vi.stubEnv('HAI_CACHE_TYPE', 'redis')
    vi.stubEnv('HAI_CACHE_HOST', 'cache.internal')
    expect(CacheConfigSchema.parse(loadConfigText('cache', generateConfigFile('cache')))).toMatchObject({ type: 'redis', host: 'cache.internal' })
    vi.stubEnv('HAI_STORAGE_TYPE', 's3')
    vi.stubEnv('HAI_STORAGE_BUCKET', 'test-bucket')
    vi.stubEnv('HAI_STORAGE_ACCESSKEYID', 'test-key')
    vi.stubEnv('HAI_STORAGE_SECRETACCESSKEY', 'test-secret')
    expect(StorageConfigSchema.parse(loadConfigText('storage', generateConfigFile('storage')))).toMatchObject({ type: 's3', bucket: 'test-bucket' })
  })

  it('真实 dotenv 解析与 core 插值保留含冒号、井号以及看似布尔/数字的字符串', () => {
    const yaml = parameterizeConfig('sample', 'label: "Ops: primary #1"\ncode: "123"\ntext: "false"\nenabled: false\n')
    const environment = renderEnvironment(configEnvironmentVariables('sample', yaml))
    for (const [name, value] of Object.entries(parseEnv(environment)))
      vi.stubEnv(name, value)
    expect(loadConfigText('sample', yaml)).toEqual({
      label: 'Ops: primary #1',
      code: '123',
      text: 'false',
      enabled: false,
    })
  })

  it('业务正文/表结构保留原样，运行参数及数组索引生成统一变量和约束', () => {
    const yaml = parameterizeConfig('ai', 'audio:\n  models:\n    - id: asr\n      timeout: 5000\n      baseUrl: https://example.com\n')
    expect(yaml).toContain('id: asr')
    expect(yaml).toContain('$' + '{HAI_AI_AUDIO_MODELS_0_BASEURL:https://example.com}')
    expect(parameterizeConfig('audit', 'userTable: hai_iam_users\n')).toContain('userTable: hai_iam_users')
    const env = generateEnvExample(['db', 'cache'])
    expect(env).toContain('sqlite | postgresql | mysql')
    expect(env).toContain('>= 1；<= 65535')
    expect(env).toContain('HAI_CACHE_CONNECTTIMEOUT=')
  })
})
