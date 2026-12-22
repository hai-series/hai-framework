import { defineConfig } from 'tsup'
import { baseConfig } from '../tsup.base'

export default defineConfig({
  ...baseConfig,
  // 发布包已经内置 WASM，避免把相同字节再次打进 source map。
  sourcemap: false,
  minify: true,
  keepNames: true,
  // cache 当前仅提供 Node 侧运行时入口
  entry: { index: 'src/index.ts' },
  // 由使用方提供 runtime 依赖，避免重复打包
  external: ['@h-ai/core', 'ioredis', 'zod'],
})
