/**
 * =============================================================================
 * @h-ai/deploy - 命令执行器测试
 * =============================================================================
 *
 * 验证命令以 command+args 数组执行、退出码判定与敏感信息脱敏。
 * 使用跨平台可用的 node 可执行文件，避免依赖 docker/podman。
 */

import { join } from 'node:path'
import process from 'node:process'
import { describe, expect, it, vi } from 'vitest'
import * as commandProcess from '../src/container/deploy-command-process.js'
import { maskSecrets, runCommand } from '../src/container/deploy-command.js'

describe('maskSecrets', () => {
  it('替换敏感片段为掩码', () => {
    expect(maskSecrets('token=abc123 rest', ['abc123'])).toBe('token=*** rest')
  })

  it('无 secrets 时原样返回', () => {
    expect(maskSecrets('plain text', [])).toBe('plain text')
    expect(maskSecrets('plain text', undefined)).toBe('plain text')
  })
})

describe('runCommand', () => {
  it('成功命令返回退出码 0 与 stdout', async () => {
    const result = await runCommand(process.execPath, ['-e', 'process.stdout.write("hello")'])
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.code).toBe(0)
      expect(result.data.stdout).toBe('hello')
    }
  })

  it('非零退出码返回 REMOTE_COMMAND_FAILED', async () => {
    const result = await runCommand(process.execPath, ['-e', 'process.exit(3)'])
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe('hai:deploy:018')
    }
  })

  it('retains bounded stdout diagnostics and masks supplied secrets on failure', async () => {
    const result = await runCommand(process.execPath, ['-e', 'process.stdout.write("native build rejected test-private-token"); process.exit(7)'], {
      secrets: ['test-private-token'],
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.message).toContain('native build rejected ***')
      expect(JSON.stringify(result)).not.toContain('test-private-token')
    }
  })

  it.each(['not-a-deploy-tool', './tool', 'docker version'])('非部署工具名 %s 在启动前拒绝', async (name) => {
    const result = await runCommand(name, ['--version'])
    expect(result).toMatchObject({
      success: false,
      error: {
        ext: {
          commandExecution: { reason: 'configuration', localTermination: 'not-started' },
        },
      },
    })
  })

  it('无法启动的命令返回失败', async () => {
    const result = await runCommand(join(process.cwd(), 'hai-nonexistent-binary-xyz'), ['--version'])
    expect(result.success).toBe(false)
  })

  it.each(['aborted', 'timeout'])('退出核验期间保留中止原因并等待终止核验（%s）', async (reason) => {
    const verifying = Promise.withResolvers<void>()
    const verified = Promise.withResolvers<boolean>()
    const terminated = Promise.withResolvers<'confirmed'>()
    const terminate = vi.fn(() => terminated.promise)
    const spawnCommand = commandProcess.spawnCommand
    const controlled = vi.spyOn(commandProcess, 'spawnCommand').mockImplementationOnce((...options) => ({
      ...spawnCommand(...options),
      treeExited: () => {
        verifying.resolve()
        return verified.promise
      },
      terminate,
    }))
    try {
      const controller = new AbortController()
      if (reason === 'timeout') {
        vi.useFakeTimers({
          toFake: ['setTimeout', 'clearTimeout'],
        })
      }
      const pending = runCommand(process.execPath, ['-e', ''], {
        signal: controller.signal,
        timeoutMs: reason === 'timeout'
          ? 10_000
          : undefined,
      })
      await verifying.promise
      if (reason === 'aborted')
        controller.abort()
      else
        await vi.advanceTimersByTimeAsync(10_000)
      expect(terminate).toHaveBeenCalledTimes(1)
      verified.resolve(true)
      terminated.resolve('confirmed')
      expect(await pending).toMatchObject({
        success: false,
        error: {
          ext: {
            commandExecution: { reason, localTermination: 'confirmed' },
          },
        },
      })
    }
    finally {
      verified.resolve(true)
      terminated.resolve('confirmed')
      controlled.mockRestore()
      vi.useRealTimers()
    }
  }, 20_000)
})
