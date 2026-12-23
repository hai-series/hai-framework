/** 本机运行的引擎与健康请求均使用本轮确定性夹具，不启动实际推理容器。 */
import { spawnSync } from 'node:child_process'
import process from 'node:process'
import { afterEach, expect, it, vi } from 'vitest'
import { cmdRun, loadManifest } from '../models/build.mjs'

vi.mock('node:child_process', () => ({
  spawnSync: vi.fn(),
}))

function completed(stdout: string) {
  return {
    pid: 1,
    output: [null, stdout, ''],
    stdout,
    stderr: '',
    status: 0,
    signal: null,
  }
}

afterEach(() => {
  vi.clearAllMocks()
  vi.restoreAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

it.each(['docker', 'podman'])('本机模型%s只绑定loopback，认证仅以变量名传入且代理配置保留', async (engine) => {
  const key = 'synthetic-test-only-model-auth'
  vi.stubEnv('HAI_MODEL_API_KEY', key)
  const output = vi.spyOn(process.stdout, 'write').mockReturnValue(true)
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 200 })))
  const command = vi.mocked(spawnSync).mockReturnValue(completed('owned-model-container'))
  await cmdRun('faster-whisper-large-v3', [
    '--device',
    'cpu',
    '--engine',
    engine,
    '--port',
    '18101',
    '--container-proxy',
    'http://model-proxy.example.invalid:10808',
  ])
  expect(output).toHaveBeenCalledWith('Container: owned-model-container\n')
  const run = command.mock.calls.find(([, args]) => args?.[0] === 'run')
  expect(run?.[1]).toEqual(expect.arrayContaining([
    '-p',
    '127.0.0.1:18101:8000',
    '--env',
    'HAI_MODEL_API_KEY',
  ]))
  expect(run?.[1]?.some(argument => argument.includes(key))).toBe(false)
  expect(run?.[2]?.env?.HAI_MODEL_API_KEY).toBe(key)
  expect(run?.[1]).toContain('HTTP_PROXY=http://model-proxy.example.invalid:10808')
  const source = loadManifest('faster-whisper-large-v3').model
  expect(run?.[1]).toContain(`HAI_MODEL_REVISION=${source?.revision}`)
  expect(run?.[1]).toContain(`HAI_MODELSCOPE_REVISION=${source?.modelscope?.revision}`)
  expect(source?.revision).not.toBe(source?.modelscope?.revision)
  if (engine === 'podman')
    expect(run?.[1]).toContain('--http-proxy=false')
})

it('模型容器提前退出时先读取日志，再按本次容器编号清理', async () => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 503 })))
  const command = vi.mocked(spawnSync).mockImplementation((_, args) => {
    switch (args?.[0]) {
      case 'run': return completed('owned-model-container')
      case 'inspect': return completed('false 17')
      case 'logs': return completed('model failed to load')
      default: return completed('')
    }
  })
  await expect(cmdRun('faster-whisper-large-v3', [
    '--device',
    'cpu',
    '--engine',
    'docker',
    '--health-timeout',
    '2000',
  ])).rejects.toThrow(/Container exited before becoming healthy \(exit code 17\)[\s\S]*model failed to load/)
  const calls = command.mock.calls.map(([, args]) => args)
  const run = calls.find(args => args?.[0] === 'run')
  expect(run).toBeDefined()
  expect(run).not.toContain('--rm')
  expect(calls.slice(-3)).toEqual([
    [
      'inspect',
      '--format',
      '{{.State.Running}} {{.State.ExitCode}}',
      'owned-model-container',
    ],
    [
      'logs',
      '--tail',
      '80',
      'owned-model-container',
    ],
    ['rm', '--force', 'owned-model-container'],
  ])
})
