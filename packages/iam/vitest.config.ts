import { mergeConfig } from 'vitest/config'
import { baseTestConfig } from '../vitest.base.ts'

export default mergeConfig(baseTestConfig, {
  resolve: {
    alias: {
      '@h-ai/credential': '../credential/src/index.ts',
      '@h-ai/cache': '../cache/src/index.ts',
      '@h-ai/core': '../core/src/index.ts',
      '@h-ai/reldb': '../reldb/src/index.ts',
    },
  },
})
