import process from 'node:process'
import { runInNewContext } from 'node:vm'
import { core, HaiCommonError } from '@h-ai/core'
import * as database from '@h-ai/reldb'
import ts from 'typescript'
import { vi } from 'vitest'
import { z } from 'zod'

/** 执行仓库内的示例。只注入示例需要的模块和应用上下文，保留异步返回值。 */
export async function execute(source: string, globals: Record<string, unknown> = {}, modules: Record<string, unknown> = {}): Promise<unknown> {
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  })
  const imports: Record<string, unknown> = {
    '@h-ai/core': { core, HaiCommonError },
    '@h-ai/reldb': database,
    'zod': { z },
    ...modules,
  }
  return runInNewContext(`(async () => {\n${outputText}\n})()`, {
    ...globals,
    exports: {},
    require(name: string) {
      if (!Object.hasOwn(imports, name))
        throw new Error(`Unexpected example dependency: ${name}`)
      return imports[name]
    },
  })
}

// 子进程只需要运行工具所需的路径，不能继承 Git 定位、配置覆盖或测试工作进程标识。
export function fixtureEnv(home: string): NodeJS.ProcessEnv {
  const { PATH, SystemRoot, TEMP, TMP, TMPDIR } = process.env
  return {
    PATH,
    SystemRoot,
    TEMP,
    TMP,
    TMPDIR,
    HOME: home,
    USERPROFILE: home,
    GIT_CONFIG_NOSYSTEM: '1',
  }
}

export function isolateConfig() {
  // 内存夹具按测试环境启动。需要验证生产约束的用例在此之后显式切换。
  vi.stubEnv('NODE_ENV', 'test')
  for (const key of Object.keys(process.env)) {
    if (key.startsWith('HAI_') || key === 'PORT' || key === 'HOST')
      vi.stubEnv(key, undefined)
  }
}
