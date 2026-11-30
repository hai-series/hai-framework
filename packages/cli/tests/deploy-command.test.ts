/**
 * =============================================================================
 * @h-ai/cli - deploy 命令测试
 * =============================================================================
 *
 * 验证 hai deploy 在失败/异常路径中也会关闭 deploy 模块，避免进程内状态泄漏。
 */

import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { core } from '@h-ai/core'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deployCommand } from '../src/commands/cli-deploy.js'

const mocks = vi.hoisted(() => ({
  loadCredentials: vi.fn(),
  init: vi.fn(),
  scan: vi.fn(),
  deployApp: vi.fn(),
  close: vi.fn(),
  writeMessage: vi.fn(),
  plan: vi.fn(),
}))

vi.mock('../src/cli-utils.js', async importOriginal => ({
  ...await importOriginal<typeof import('../src/cli-utils.js')>(),
  writeCliMessage: mocks.writeMessage,
}))

vi.mock('@h-ai/deploy', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@h-ai/deploy')>()
  return {
    ...actual,
    deploy: {
      ...actual.deploy,
      createDeploymentPlan: mocks.plan,
      credentials: { load: mocks.loadCredentials },
      init: mocks.init,
      scan: mocks.scan,
      deployApp: mocks.deployApp,
      close: mocks.close,
    },
  }
})

let tmpRoot: string

function createDeployApp(): string {
  const appDir = join(tmpRoot, 'serv')
  mkdirSync(join(appDir, 'config'), { recursive: true })
  writeFileSync(
    join(appDir, 'hai.json'),
    JSON.stringify({
      deploy: {
        provider: { type: 'vercel', token: 'test-token' },
      },
    }),
    'utf-8',
  )
  writeFileSync(join(appDir, '.env.prod'), 'HAI_CORE_ENV=production\n')
  return appDir
}

beforeEach(() => {
  core.i18n.setGlobalLocale('en-US')
  tmpRoot = mkdtempSync(join(tmpdir(), 'hai-cli-deploy-'))
  writeFileSync(join(tmpRoot, '.env.prod'), 'HAI_CORE_ENV=production\n')
  vi.clearAllMocks()
  mocks.loadCredentials.mockReturnValue({ success: true, data: [] })
  mocks.scan.mockResolvedValue({
    success: true,
    data: {
      appName: 'serv',
      isSvelteKit: true,
      adapterInstalled: true,
      requiredServices: [],
    },
  })
  mocks.init.mockResolvedValue({ success: true, data: undefined })
  mocks.close.mockResolvedValue(undefined)
  mocks.plan.mockResolvedValue({
    success: true,
    data: {
      baseline: { state: 'not-inspected' },
    },
  })
})

afterEach(() => {
  rmSync(tmpRoot, { recursive: true, force: true })
})

describe('deployCommand', () => {
  it.each(['en-US', 'zh-CN', 'ja-JP'])('清楚区分恢复验证结果并说明数据边界 (%s)', async (locale) => {
    core.i18n.setGlobalLocale(locale)
    const expected = {
      'en-US': [
        'not required',
        'Business data was not reverted',
        'failed recovery verification',
        'newly deployed services were stopped',
      ],
      'zh-CN': [
        '无需恢复',
        '业务数据未回退',
        '未通过恢复验证',
        '已停止本次新服务',
      ],
      'ja-JP': [
        '復旧は不要',
        '業務データは元に戻していません',
        '復旧確認に失敗',
        '新しいサービスを停止',
      ],
    }
    for (const [index, remoteRecovery] of [
      'not-needed',
      'passed',
      'failed',
      'stopped',
    ].entries()) {
      mocks.writeMessage.mockClear()
      mocks.deployApp.mockResolvedValue({
        success: false,
        error: {
          message: 'deployment failed',
          ext: {
            commandExecution: {
              reason: 'timeout',
              localTermination: 'confirmed',
              remoteExecution: 'finished',
              remoteRecovery,
            },
          },
        },
      })
      await expect(deployCommand({
        env: 'prod',
        yes: true,
        appDir: createDeployApp(),
        cwd: tmpRoot,
      })).rejects.toThrow('deployment failed')
      expect(mocks.writeMessage.mock.calls.map(([message]) => String(message)).join('\n')).toContain(expected[locale as keyof typeof expected][index])
    }
  })

  it.each([false, true])('计划模式只读且不加载/保存凭据、不初始化或部署，远端检查=%s', async (inspectRemote) => {
    const appDir = createDeployApp()
    const levelBefore = core.logger.getLevel()
    const before = readdirSync(tmpRoot, { recursive: true })
    const envBefore = readFileSync(join(appDir, '.env.prod'), 'utf8')
    const processBefore = { ...process.env }
    await deployCommand({
      cwd: tmpRoot,
      appDir,
      env: 'prod',
      plan: true,
      inspectRemote,
      yes: true,
    })
    expect(mocks.plan).toHaveBeenCalledWith(appDir, expect.anything(), expect.objectContaining({ inspectRemote }))
    expect(mocks.loadCredentials).not.toHaveBeenCalled()
    expect(mocks.init).not.toHaveBeenCalled()
    expect(mocks.deployApp).not.toHaveBeenCalled()
    expect(mocks.writeMessage).toHaveBeenCalledOnce()
    expect(JSON.parse(mocks.writeMessage.mock.calls[0][0])).toMatchObject({
      baseline: { state: 'not-inspected' },
    })
    expect(core.logger.getLevel()).toBe(levelBefore)
    expect(readdirSync(tmpRoot, { recursive: true })).toEqual(before)
    expect(readFileSync(join(appDir, '.env.prod'), 'utf8')).toBe(envBefore)
    expect(process.env).toEqual(processBefore)
  })

  it('部署使用目标环境的日志级别，失败退出后恢复原值', async () => {
    const appDir = createDeployApp()
    const levelBefore = core.logger.getLevel()
    writeFileSync(join(appDir, '.env.prod.local'), 'HAI_CORE_LOGGING_LEVEL=debug\n')
    vi.stubEnv('HAI_CORE_LOGGING_LEVEL', undefined)
    let observedLevel: string | undefined
    mocks.init.mockImplementationOnce(async () => {
      observedLevel = core.logger.getLevel()
      return {
        success: false,
        error: { message: 'initialization failed' },
      }
    })
    try {
      await expect(deployCommand({
        cwd: tmpRoot,
        appDir,
        env: 'prod',
        yes: true,
      })).rejects.toThrow('initialization failed')
      expect(observedLevel).toBe('debug')
      expect(core.logger.getLevel()).toBe(levelBefore)
    }
    finally {
      vi.unstubAllEnvs()
    }
  })

  it('reports the invalid deployment field and expected type without echoing the value', async () => {
    const appDir = createDeployApp()
    const path = join(appDir, 'hai.json')
    writeFileSync(path, JSON.stringify({
      deploy: {
        provider: {
          type: 'docker-ssh',
          expose: { hostPort: 'fixture-private-value' },
        },
      },
    }))
    const command = deployCommand({
      cwd: tmpRoot,
      appDir,
      env: 'prod',
      plan: true,
      yes: true,
    })
    await expect(command).rejects.toThrow(path)
    await expect(command).rejects.toThrow(/deploy\.provider\.expose\.hostPort.*expected number/)
    await expect(command).rejects.not.toThrow('fixture-private-value')
    expect(mocks.plan).not.toHaveBeenCalled()
  })

  it.each([
    { inspectRemote: true },
    { plan: true, build: true },
    { plan: true, bundleOnly: true },
    { plan: true, output: 'bundle.tar' },
  ])('拒绝只读模式的冲突参数 %j', async (options) => {
    const appDir = createDeployApp()
    await expect(deployCommand({
      cwd: tmpRoot,
      appDir,
      env: 'prod',
      yes: true,
      ...options,
    })).rejects.toThrow()
    expect(mocks.loadCredentials).not.toHaveBeenCalled()
    expect(mocks.init).not.toHaveBeenCalled()
    expect(mocks.deployApp).not.toHaveBeenCalled()
  })
  it.each(['en-US', 'zh-CN'])('未知或已结束的远端状态与本地终止结论分别展示 (%s)', async (locale) => {
    core.i18n.setGlobalLocale(locale)
    for (const remoteExecution of ['unknown', 'finished']) {
      mocks.deployApp.mockResolvedValue({
        success: false,
        error: {
          message: 'command interrupted',
          ext: {
            commandExecution: {
              reason: 'timeout',
              localTermination: 'confirmed',
              remoteExecution,
              deploymentId: 'deployment-1',
              resultFile: '/srv/app/result-deployment-1.json',
            },
          },
        },
      })
      await expect(deployCommand({
        env: 'prod',
        yes: true,
        appDir: createDeployApp(),
        cwd: tmpRoot,
        verbose: false,
      })).rejects.toThrow('command interrupted')
    }
    const text = mocks.writeMessage.mock.calls.map(([message]) => String(message)).join('\n')
    expect(text).toContain('/srv/app/result-deployment-1.json')
    expect(text).toContain(locale === 'en-US'
      ? 'Local command tree: confirmed exited'
      : '本地命令进程树：已确认全部退出')
    expect(text).toContain(locale === 'en-US'
      ? 'Remote deployment execution: unknown'
      : '远端部署执行状态：未知')
    expect(text).toContain(locale === 'en-US'
      ? 'script and recovery finished'
      : '脚本与恢复已结束')
  })
  it.each([
    ['en-US', 'Deploy failed: network unavailable'],
    ['zh-CN', '部署失败：network unavailable'],
  ])('localizes deployment failures in %s', async (locale, message) => {
    core.i18n.setGlobalLocale(locale)
    mocks.deployApp.mockResolvedValue({
      success: false,
      error: { message: 'network unavailable' },
    })
    await expect(deployCommand({
      env: 'prod',
      yes: true,
      appDir: createDeployApp(),
      cwd: tmpRoot,
      verbose: false,
    })).rejects.toThrow(message)
    expect(mocks.close).toHaveBeenCalledOnce()
  })
  it.each(['credentials', 'scan', 'init'])('propagates failure from %s to the CLI entry', async (stage) => {
    const appDir = createDeployApp()
    const failed = {
      success: false,
      error: { code: 'test', message: 'stage rejected' },
    }
    if (stage === 'credentials')
      mocks.loadCredentials.mockReturnValue(failed)
    if (stage === 'scan')
      mocks.scan.mockResolvedValue(failed)
    if (stage === 'init')
      mocks.init.mockResolvedValue(failed)
    await expect(deployCommand({
      env: 'prod',
      yes: true,
      appDir,
      cwd: tmpRoot,
      verbose: false,
    })).rejects.toThrow('stage rejected')
    expect(mocks.deployApp).not.toHaveBeenCalled()
  })

  it('rejects missing configuration', async () => {
    await expect(deployCommand({
      env: 'prod',
      yes: true,
      cwd: tmpRoot,
      verbose: false,
    })).rejects.toThrow('Deploy config not found')
  })

  it.each(['en-US', 'zh-CN'])('deploy 成功时应透传参数并关闭 deploy 模块 (%s)', async (locale) => {
    core.i18n.setGlobalLocale(locale)
    const appDir = createDeployApp()
    mocks.deployApp.mockResolvedValue({
      success: true,
      data: {
        url: 'https://example.test',
        deploymentId: 'dep_123',
        envVarsSet: ['HAI_ENV'],
      },
    })

    await deployCommand({
      env: 'prod',
      yes: true,
      appDir,
      cwd: tmpRoot,
      skipMiddleware: true,
      verbose: false,
    })

    expect(mocks.deployApp).toHaveBeenCalledWith(appDir, expect.objectContaining({
      skipMiddleware: true,
      environment: 'prod',
      envDir: appDir,
      serviceModes: {},
    }))
    expect(mocks.close).toHaveBeenCalledTimes(1)
    const output = mocks.writeMessage.mock.calls.map(([message]) => message).join('\n')
    expect(output).toContain('dep_123')
    expect(output).not.toContain('HAI_')
  })

  it('deployApp 返回失败时应关闭 deploy 模块', async () => {
    const appDir = createDeployApp()
    mocks.deployApp.mockResolvedValue({
      success: false,
      error: { code: 'hai:deploy:001', message: 'deploy failed' },
    })

    await expect(deployCommand({
      env: 'prod',
      yes: true,
      appDir,
      cwd: tmpRoot,
      verbose: false,
    })).rejects.toThrow('Deploy failed')

    expect(mocks.close).toHaveBeenCalledTimes(1)
  })

  it('shows an ongoing Vercel deployment with its ID', async () => {
    mocks.deployApp.mockResolvedValue({
      success: true,
      data: {
        status: 'building',
        deploymentId: 'dpl_pending',
        url: 'https://fixture.vercel.app',
        envVarsSet: [],
      },
    })
    await deployCommand({
      env: 'prod',
      yes: true,
      appDir: createDeployApp(),
      cwd: tmpRoot,
      verbose: false,
    })
    const output = mocks.writeMessage.mock.calls.map(([message]) => message).join('\n')
    expect(output).toContain('Vercel is still building the deployment')
    expect(output).toContain('dpl_pending')
  })

  it('shows the Vercel deployment ID when status confirmation fails', async () => {
    mocks.deployApp.mockResolvedValue({
      success: false,
      error: {
        message: 'Platform status unavailable',
        ext: { vercelDeploymentId: 'dpl_failed' },
      },
    })
    await expect(deployCommand({
      env: 'prod',
      yes: true,
      appDir: createDeployApp(),
      cwd: tmpRoot,
      verbose: false,
    }))
      .rejects
      .toThrow('Platform status unavailable')
    expect(mocks.writeMessage.mock.calls.map(([message]) => message).join('\n')).toContain('dpl_failed')
  })

  it('shows packaged bundle instructions once without an environment variable summary', async () => {
    const appDir = createDeployApp()
    const bundlePath = join(tmpRoot, '.hai/deploy/prod/bundle-1.0.0.tar')
    mocks.deployApp.mockResolvedValue({
      success: true,
      data: {
        deploymentId: 'dep_packaged',
        status: 'packaged',
        bundlePath,
        instructions: `Deployment bundle: ${bundlePath}\nRun deploy.ps1 or deploy.sh.`,
        envVarsSet: ['HAI_ADMIN_DEFAULT_PASSWORD', 'NODE_ENV', 'PORT'],
      },
    })

    await deployCommand({
      env: 'prod',
      yes: true,
      appDir,
      cwd: tmpRoot,
      skipMiddleware: true,
      verbose: false,
    })

    const output = mocks.writeMessage.mock.calls.map(([message]) => message).join('\n')
    expect(output.split(bundlePath)).toHaveLength(2)
    expect(output).toContain('deploy.ps1')
    expect(output).not.toMatch(/HAI_ADMIN_DEFAULT_PASSWORD|NODE_ENV|PORT/)
    expect(mocks.close).toHaveBeenCalledOnce()
  })

  it('deployApp 抛出异常时也应关闭 deploy 模块', async () => {
    const appDir = createDeployApp()
    mocks.deployApp.mockRejectedValue(new Error('unexpected deploy error'))

    await expect(deployCommand({
      env: 'prod',
      yes: true,
      appDir,
      cwd: tmpRoot,
      verbose: false,
    })).rejects.toThrow('unexpected deploy error')

    expect(mocks.close).toHaveBeenCalledTimes(1)
  })
})
