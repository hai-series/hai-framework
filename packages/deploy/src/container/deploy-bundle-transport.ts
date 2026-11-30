import type { CommandOptions } from './deploy-command.js'
import type { SshExecutor } from './deploy-ssh.js'
import { randomBytes } from 'node:crypto'
import { basename } from 'node:path'
import { artifactChecksum } from '../deploy-artifact.js'
import { deploymentRootFunction, shellArgument } from './deploy-shell.js'

/**
 * SDK 和交付脚本共用同一套远端暂存与完整性校验规则。
 * @example 模块内部上下文
 * ```ts
 * const prepare = ['sh -c', prepareBundleTransferArgument, 'sh /opt/hai/apps/shop upload-example'].join(' ')
 * ```
 */
export const prepareBundleTransferArgument = shellArgument([
  'set -eu; umask 077;',
  `${deploymentRootFunction};`,
  'root=$(deployment_root "$1");',
  'incoming="$root/incoming";',
  'test ! -L "$incoming";',
  'mkdir -p -- "$incoming";',
  'chmod 700 -- "$root" "$incoming";',
  'mkdir -- "$incoming/$2"',
].join(' '))

/**
 * 失败时保留本次独占上传及解包目录，由运维核对失败证据。
 * @example 模块内部上下文
 * ```ts
 * function apply(checksum: string): string {
 *   const argumentsForBundle = ['/opt/hai/apps/shop', 'upload-example', 'shop.tar', checksum, 'apply.sh'].map(shellArgument)
 *   return ['sh -c', applyBundleTransferArgument, 'sh', ...argumentsForBundle].join(' ')
 * }
 * ```
 */
export const applyBundleTransferArgument = shellArgument([
  'set -eu; umask 077;',
  `${deploymentRootFunction};`,
  'root=$(deployment_root "$1");',
  'incoming="$root/incoming"; stage="$incoming/$2"; archive="$stage/$3"; contents="$stage/.contents";',
  'test ! -L "$incoming" && test -d "$stage" && test ! -L "$stage" && test -f "$archive" && test ! -L "$archive" || exit 1;',
  'chmod 600 -- "$archive";',
  'cd -- "$stage";',
  'printf "%s  %s\\n" "$4" "$3" | sha256sum --check --status - || { printf "Deployment archive checksum verification failed.\\n" >&2; exit 1; };',
  'mkdir -- "$contents";',
  'tar -xf "$archive" -C "$contents";',
  'sh "$contents/$5" "$root";',
  'cd -- "$root";',
  'rm -rf -- "$stage" || printf "[WARN] Deployment passed; incoming archive cleanup failed\\n" >&2',
].join(' '))

/**
 * 将已验证的私有部署包上传并执行其固定入口；回执和远端运行状态由调用方核验。
 * @example 模块内部上下文
 * ```ts
 * async function launch(ssh: SshExecutor) {
 *   return await uploadAndApplyBundle(ssh, '/workspace/shop.tar', '/opt/hai/apps/shop', 'apply.sh')
 * }
 * ```
 */
export async function uploadAndApplyBundle(
  ssh: SshExecutor,
  bundlePath: string,
  remoteDir: string,
  startName: string,
  options: Pick<CommandOptions, 'signal' | 'onOutput' | 'secrets' | 'discardOutput'> & { bundleSha256?: string } = {},
) {
  const { bundleSha256, ...commandOptions } = options
  const checksum = bundleSha256 ?? await artifactChecksum(bundlePath, options.signal)
  const transfer = `upload-${randomBytes(12).toString('hex')}`
  const bundle = basename(bundlePath)
  const destination = [remoteDir, transfer].map(shellArgument).join(' ')
  const prepared = await ssh.exec(`sh -c ${prepareBundleTransferArgument} sh ${destination}`, { signal: commandOptions.signal })
  if (!prepared.success)
    return { started: false as const, result: prepared }
  const uploaded = await ssh.upload(bundlePath, `${remoteDir}/incoming/${transfer}/${bundle}`, { signal: commandOptions.signal })
  if (!uploaded.success)
    return { started: false as const, result: uploaded }
  const applyArguments = [bundle, checksum, startName].map(shellArgument).join(' ')
  const result = await ssh.exec(
    `sh -c ${applyBundleTransferArgument} sh ${destination} ${applyArguments}`,
    { timeoutMs: 600_000, ...commandOptions },
  )
  return { started: true as const, result }
}
