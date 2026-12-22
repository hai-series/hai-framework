import { defineConfig } from 'tsup'
import { baseConfig } from '../tsup.base'

export default defineConfig({
  ...baseConfig,
  // 发布包已经内置 WASM，避免把相同字节再次打进 source map。
  sourcemap: false,
  minify: true,
  keepNames: true,
  entry: {
    node: 'src/index.ts',
    browser: 'src/core-index.browser.ts',
  },
  external: ['yaml', 'pino', 'zod'],
  noExternal: ['loglevel', 'fflate/browser'],
})
