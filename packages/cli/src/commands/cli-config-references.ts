/**
 * 仅扫描源码，生成总表时不依赖待生成的配置目录。
 * @module cli-config-references
 */
/**
 * 按源码顺序提取进程变量、Vite 变量和配置占位符，保留占位符中的默认值。
 * @param content - 待扫描的源码或模板，不读取本机环境
 * @returns 变量名和原始默认值。重复引用由调用方按各自的来源优先级合并
 * @example 模块内部上下文
 * ```ts
 * const entries = Array.from(runtimeEnvironmentReferences('process.env.PORT'))
 * const [name, fallback] = entries[0] // PORT、空字符串
 * ```
 */
export function* runtimeEnvironmentReferences(content: string): Generator<[string, string]> {
  for (const match of content.matchAll(/\bcore\.module\.requiresSharedState\(\s*process\.env\s*(?:,\s*)?\)|(?:process\.env|import\.meta\.env)(?:\?\.)?\.?(?:([A-Z][A-Z0-9_]+)|\[['"]([A-Z][A-Z0-9_]+)['"]\])|\$\{((?:HAI_|PUBLIC_|VITE_)[A-Z0-9_]+)(?::([^}]*))?\}/g)) {
    // 传递完整进程环境时，四个开关由 Core 间接读取。传入业务对象时只识别其中显式引用。
    if (match[0].startsWith('core.')) {
      for (const key of [
        'NODE_ENV',
        'HAI_CORE_ENV',
        'HAI_E2E',
        'HAI_E2E_MOCK',
      ])
        yield [key, '']
      continue
    }
    const name = match[1] ?? match[2] ?? match[3]
    if (name.endsWith('_') || (match[0].startsWith('import.meta.env') && [
      'SSR',
      'MODE',
      'DEV',
      'PROD',
      'BASE_URL',
    ].includes(name))) {
      continue
    }
    yield [name, match[4] ?? '']
  }
}
