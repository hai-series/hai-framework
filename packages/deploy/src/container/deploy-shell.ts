import { deployM } from '../deploy-i18n.js'

/**
 * 将可信配置编码为一个 shell 参数。
 * @param value - 受信值，编码为一个远端 shell 参数。
 * @returns 可作为一个远端 shell 参数的编码文本。
 * @example 模块内部上下文
 * ```ts
 * const encoded = shellArgument("Shop's app")
 * void encoded
 * ```
 */
export function shellArgument(value: string): string {
  if (typeof value !== 'string' || value.includes('\0'))
    throw new TypeError(deployM('deploy_commandExecutionFailed'))
  return `'${value.replaceAll('\'', '\'"\'"\'')}'`
}

/**
 * 解析现有链接及尚未创建的末级目录，所有调用方在变更权限前拒绝宿主根目录。
 * @example 模块内部上下文
 * ```ts
 * const command = [deploymentRootFunction, 'deployment_root /opt/hai/apps/shop'].join('; ')
 * ```
 */
export const deploymentRootFunction = [
  'deployment_root() {',
  'resolved=$(realpath -m -- "$1") || return 1;',
  'if [ "$resolved" = / ]; then',
  'printf "The filesystem root cannot be used as a deployment directory.\\n" >&2;',
  'return 1;',
  'fi;',
  'printf "%s\\n" "$resolved";',
  '}',
].join(' ')
