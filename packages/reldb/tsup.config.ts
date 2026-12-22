import { defineConfig } from 'tsup'
import { baseConfig } from '../tsup.base'

export default defineConfig({
  ...baseConfig,
  // 发布包已经内置 WASM，避免把相同字节再次打进 source map。
  sourcemap: false,
  minify: true,
  keepNames: true,
  // 运行时入口只用于 Node；配置 Schema 子路径仅依赖 Zod，供 CLI 和浏览器校验。
  entry: { index: 'src/index.ts', schemas: 'src/reldb-config.ts' },
  // 由使用方提供 runtime 依赖，避免重复打包
  external: [
    '@h-ai/core',
    'better-sqlite3',
    'pg',
    'mysql2',
    'zod',
  ],
  // SQLite Worker 及其 WAL 驱动桥由 worker_threads 直接加载，构建后复制到 dist。
  onSuccess: 'node scripts/copy-sqlite-worker.mjs',
})
