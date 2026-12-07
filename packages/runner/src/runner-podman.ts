import type { RunnerConfig, RunnerEnvironment, RunnerResources } from './runner-config.js'
import { execFile, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { constants } from 'node:fs'
import { lstat, mkdir, open, readlink, realpath, stat, statfs, symlink, unlink } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import process from 'node:process'
import { promisify } from 'node:util'
import { core } from '@h-ai/core'

const execute = promisify(execFile)
const logger = core.logger.child({ module: 'runner', scope: 'podman' })
const lockName = '.hai-runner-lock'
const guardName = '.hai-runner-guard'
const mib = 1024n * 1024n
// 外层 /state、/tmp 和 /dev/shm 仍计入任务 scratch 预算。
const runtimeScratchMiB = 64 + 128 + 1
const attemptPattern = /^[a-f\d]{64}$/u
const slotPath = /^\/[\w./-]+$/u

/**
 * 节点预检通过的独立任务挂载，身份由设备号和 inode 组成，容量以 MiB 计。
 * @example 模块内部上下文
 * ```ts
 * const slot: PodmanDisk = { path: '/srv/hai/slot-1', identity: '2049:2', sizeMiB: 6144 }
 * ```
 */
export interface PodmanDisk {
  path: string
  identity: string
  sizeMiB: number
}

/**
 * 持久化的任务磁盘身份。运行负载只挂载该分区内以 attempt 命名的目录。
 * @example 模块内部上下文
 * ```ts
 * function ownershipRecord({ path, identity }: PodmanDisk): PodmanDiskIdentity {
 *   return { path, identity }
 * }
 * ```
 */
export type PodmanDiskIdentity = Pick<PodmanDisk, 'path' | 'identity'>

/**
 * 通过节点探测的磁盘按运行环境 ID 索引。未通过的环境没有条目。
 * @example 模块内部上下文
 * ```ts
 * function slotsFor(admission: PodmanAdmission, environmentId: string) {
 *   return admission.get(environmentId) ?? []
 * }
 * ```
 */
export type PodmanAdmission = ReadonlyMap<string, readonly PodmanDisk[]>

function absent(error: unknown) {
  if (!(error instanceof Error && 'code' in error && error.code === 'ENOENT'))
    throw error
  return undefined
}

async function describeDisk(path: string): Promise<PodmanDisk> {
  if (!slotPath.test(path) || await realpath(path) !== path)
    throw new Error('Invalid Podman task disk path')
  const [root, parent, fs] = await Promise.all([
    lstat(path, { bigint: true }),
    stat(dirname(path), { bigint: true }),
    statfs(path, { bigint: true }),
  ])
  // 根必须是节点账户私有的独立 ext4/XFS 挂载，硬限制涵盖字节数和 inode。
  if (!root.isDirectory() || root.dev === parent.dev || root.uid !== BigInt(process.getuid?.() ?? -1)
    || (root.mode & 0o077n) !== 0n || ![0xEF53n, 0x58465342n].includes(fs.type) || fs.files === 0n) {
    throw new Error('Podman requires a private task disk')
  }
  const bytes = fs.blocks * fs.bsize
  return {
    path,
    identity: `${root.dev}:${root.ino}`,
    sizeMiB: Number((bytes + mib - 1n) / mib),
  }
}

/**
 * 从候选磁盘中选择身份与容量仍匹配且没有占用标记的一项。所有候选不可用时返回 undefined。
 * @example 模块内部上下文
 * ```ts
 * function chooseSlot(disks: readonly PodmanDisk[]) {
 *   return availablePodmanDisk(disks)
 * }
 * ```
 */
export async function availablePodmanDisk(disks: readonly PodmanDisk[]) {
  for (const disk of disks) {
    try {
      const current = await describeDisk(disk.path)
      if (current.identity === disk.identity && current.sizeMiB === disk.sizeMiB
        && !await lstat(join(disk.path, lockName)).catch(absent)) {
        return disk
      }
    }
    catch {
      // 挂载失效或被更换时不能作为任务磁盘。
    }
  }
  return undefined
}

async function withDiskLock<T>(disk: PodmanDiskIdentity, action: () => Promise<T>) {
  if ((await describeDisk(disk.path)).identity !== disk.identity)
    throw new Error('Podman task disk changed')
  const guard = await open(join(disk.path, guardName), constants.O_CREAT | constants.O_RDWR | constants.O_NOFOLLOW, 0o600)
  try {
    const info = await guard.stat({ bigint: true })
    if (!info.isFile() || !disk.identity.startsWith(`${info.dev}:`))
      throw new Error('Podman task lock is invalid')
    // flock 锁定同一个打开文件描述，辅助进程退出后由 Runner 的句柄继续持有。
    const lock = spawn('flock', ['--exclusive', '--timeout', '5', '3'], {
      stdio: ['ignore', 'ignore', 'ignore', guard.fd],
    })
    const [status] = await once(lock, 'exit')
    if (status !== 0)
      throw new Error('Podman task disk lock unavailable')
    return await action()
  }
  finally {
    await guard.close()
  }
}

/**
 * 在已核验的磁盘上为 64 位十六进制 attempt 创建私有目录并记录归属。
 * 已占用时返回 undefined。无效 attempt、磁盘身份变化或创建失败时抛错。
 * @example 模块内部上下文
 * ```ts
 * function allocateTaskDisk(disk: PodmanDisk, attempt: string) {
 *   return acquirePodmanDisk(disk, attempt)
 * }
 * ```
 */
export async function acquirePodmanDisk(disk: PodmanDiskIdentity, attempt: string) {
  if (!attemptPattern.test(attempt))
    throw new Error('Podman task attempt is invalid')
  return withDiskLock(disk, async () => {
    const lock = join(disk.path, lockName)
    if (await lstat(lock).catch(absent))
      return undefined
    // 持久标记位于任务挂载之外，重启后可从原节点重新核验。
    await symlink(attempt, lock)
    const path = join(disk.path, attempt)
    await mkdir(path, { mode: 0o700 })
    await Promise.all([
      mkdir(join(path, 'engine'), { mode: 0o700 }).then(() => mkdir(join(path, 'engine', 'tmp'), { mode: 0o700 })),
      mkdir(join(path, 'workspace'), { mode: 0o755 }),
      mkdir(join(path, 'output'), { mode: 0o700 }),
    ])
    return path
  })
}

/**
 * 核对磁盘和 attempt 归属，删除任务目录后解除占用。身份不符或清理无法确认时抛错。
 * @example 模块内部上下文
 * ```ts
 * async function cleanupStoppedTask(disk: PodmanDiskIdentity, attempt: string) {
 *   await releasePodmanDisk(disk, attempt)
 * }
 * ```
 */
export async function releasePodmanDisk(disk: PodmanDiskIdentity, attempt: string) {
  if (!attemptPattern.test(attempt))
    throw new Error('Podman task attempt is invalid')
  await withDiskLock(disk, async () => {
    const lock = join(disk.path, lockName)
    const holder = await readlink(lock).catch(absent)
    const path = join(disk.path, attempt)
    const entry = await lstat(path, { bigint: true }).catch(absent)
    if (holder !== attempt) {
      if (!entry)
        return
      throw new Error('Podman task disk lock changed')
    }
    if (entry) {
      if (!entry.isDirectory() || !disk.identity.startsWith(`${entry.dev}:`))
        throw new Error('Podman task directory changed')
      // 用宿主 Rootless Podman 的映射删除内层 subordinate UID 创建的文件。
      await execute('podman', [
        'unshare',
        '/bin/rm',
        '-rf',
        '--one-file-system',
        '--',
        path,
      ], {
        timeout: 30_000,
        maxBuffer: 16_384,
      })
    }
    if (await lstat(path).catch(absent))
      throw new Error('Podman task disk cleanup could not be verified')
    await unlink(lock)
  })
}

/**
 * 验证当前节点使用本地 rootless Podman、cgroup v2、crun 和 TUN 设备。
 * 探测失败或不满足前提时抛错。
 * @example 模块内部上下文
 * ```ts
 * async function probeEngine() {
 *   await validateLocalRootlessPodman()
 * }
 * ```
 */
export async function validateLocalRootlessPodman() {
  const { stdout } = await execute('podman', [
    'info',
    '--format',
    '{{.Host.ServiceIsRemote}} {{.Host.Security.Rootless}} {{.Host.CgroupsVersion}} {{.Host.OCIRuntime.Name}}',
  ], { timeout: 15_000, maxBuffer: 8192 })
  if (stdout.trim() !== 'false true v2 crun' || !(await stat('/dev/net/tun')).isCharacterDevice())
    throw new Error('Local Rootless Podman with crun, cgroup v2 and TUN is required')
}

/**
 * 内层容器任务镜像的固定启动入口。
 * @example 模块内部上下文
 * ```ts
 * const entrypointArg = '--entrypoint=' + podmanEntrypoint
 * ```
 */
export const podmanEntrypoint = '/usr/local/libexec/hai-podman'

/**
 * 以本次磁盘目录构造 Podman 挂载与运行参数。output 为 true 时挂载结构化结果目录。
 * @example 模块内部上下文
 * ```ts
 * function taskArguments(acquiredPath: string) {
 *   return podmanTaskFlags(acquiredPath, true)
 * }
 * ```
 */
export function podmanTaskFlags(path: string, output: boolean) {
  return [
    '--userns=keep-id:uid=1000,gid=1000',
    '--cap-add=SETUID',
    '--cap-add=SETGID',
    '--cap-add=SYS_CHROOT',
    // 内层 OCI 进程需要重新挂载自己的 proc；外层 PID、UTS、IPC 和网络保持独占。
    '--security-opt=unmask=/proc/*',
    '--device=/dev/net/tun',
    '--tmpfs',
    '/state:rw,nosuid,nodev,mode=1777,size=64m',
    '--tmpfs',
    '/tmp:rw,nosuid,nodev,mode=1777,size=128m',
    '--mount',
    `type=bind,source=${join(path, 'workspace')},target=/workspace`,
    '--mount',
    `type=bind,source=${join(path, 'engine')},target=/engine`,
    '--mount',
    `type=bind,source=${join(path, 'engine/tmp')},target=/var/tmp`,
    ...(output
      ? ['--mount', `type=bind,source=${join(path, 'output')},target=/output`]
      : []),
  ]
}

async function probeDisk(disk: PodmanDisk, environment: RunnerEnvironment, resources: RunnerResources) {
  const attempt = randomBytes(32).toString('hex')
  const name = `hai-podman-probe-${attempt}`
  const options = { timeout: 75_000, maxBuffer: 16384 }
  try {
    if (environment.network) {
      const { stdout } = await execute('podman', [
        'network',
        'inspect',
        '--format',
        '{{.Internal}} {{.Driver}}',
        environment.network,
      ], options)
      if (stdout.trim() !== 'true bridge')
        return false
    }
    const path = await acquirePodmanDisk(disk, attempt)
    if (!path)
      return false
    await execute('podman', [
      'run',
      '--rm',
      '--name',
      name,
      '--pull=never',
      '--read-only',
      '--read-only-tmpfs=false',
      '--cap-drop=ALL',
      '--http-proxy=false',
      '--user=1000:1000',
      '--ipc=private',
      '--cgroupns=private',
      `--network=${environment.network ?? 'none'}`,
      '--shm-size=1m',
      `--cpus=${resources.cpu}`,
      `--memory=${resources.memoryMiB}m`,
      `--memory-swap=${resources.memoryMiB}m`,
      `--pids-limit=${resources.pids}`,
      ...podmanTaskFlags(path, false),
      `--entrypoint=${podmanEntrypoint}`,
      environment.image,
      '--probe',
      String(resources.memoryMiB * 1024 * 1024),
      String(resources.pids),
    ], options)
    return true
  }
  catch {
    return false
  }
  finally {
    await execute('podman', [
      'rm',
      '--force',
      '--ignore',
      '--time=1',
      name,
    ], { ...options, timeout: 15_000 })
    await releasePodmanDisk(disk, attempt)
  }
}

/**
 * 启动时探测符合各环境架构与磁盘预算的本地任务槽。
 * 节点不可用时返回空映射，单个环境失败时只省略相应条目。
 * @example 模块内部上下文
 * ```ts
 * async function loadSlots(config: RunnerConfig, environmentId: string) {
 *   const admission = await admitNestedPodman(config)
 *   return admission.get(environmentId) ?? []
 * }
 * ```
 */
export async function admitNestedPodman(config: RunnerConfig): Promise<PodmanAdmission> {
  const environments = config.environments.filter(environment =>
    environment.runtimeProfile && (!environment.architecture || environment.architecture === process.arch))
  const admitted = new Map<string, readonly PodmanDisk[]>()
  if (!config.executor || !environments.length)
    return admitted
  const disks = new Map<string, PodmanDisk>()
  try {
    if (config.engine !== 'podman' || !config.podmanStorageSlots.length)
      throw new Error('Missing Podman executor configuration')
    await validateLocalRootlessPodman()
    for (const path of config.podmanStorageSlots) {
      const disk = await describeDisk(path)
      const device = disk.identity.split(':', 1)[0]!
      if (disks.has(device))
        throw new Error('Task disks must be independent')
      disks.set(device, disk)
    }
  }
  catch {
    logger.warn('Nested Rootless Podman node is unavailable', { nodeId: config.nodeId })
    return admitted
  }
  for (const environment of environments) {
    const eligible = [
      ...disks.values(),
    ].filter(disk =>
      disk.sizeMiB + runtimeScratchMiB <= environment.resources.scratchMiB)
    const verified: PodmanDisk[] = []
    for (const disk of eligible) {
      if (!await availablePodmanDisk([disk]))
        continue
      try {
        if (await probeDisk(disk, environment, environment.resources))
          verified.push(disk)
      }
      catch {
        logger.warn('Nested Rootless Podman probe cleanup could not be verified', { nodeId: config.nodeId, environmentId: environment.id })
      }
    }
    if (verified.length)
      admitted.set(environment.id, verified)
    else
      logger.warn('Nested Rootless Podman environment did not pass its node probe', { nodeId: config.nodeId, environmentId: environment.id })
  }
  return admitted
}
