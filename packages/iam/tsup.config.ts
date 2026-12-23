import { defineConfig } from 'tsup'
import { baseConfig } from '../tsup.base'

export default defineConfig({
  ...baseConfig,
  entry: {
    'index': 'src/index.ts',
    'browser': 'src/iam-index.browser.ts',
    'read-cache-maintenance': 'src/iam-cache-maintenance.ts',
  },
  external: [
    '@h-ai/core',
    '@h-ai/audit',
    '@h-ai/crypto',
    '@h-ai/reldb',
    '@h-ai/cache',
    '@h-ai/reach',
    'zod',
    'ldapts',
    'openid-client',
    '@h-ai/credential',
    'altcha/lib',
  ],
})
