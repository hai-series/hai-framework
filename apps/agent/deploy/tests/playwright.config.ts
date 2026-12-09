import { join } from 'node:path'
import process from 'node:process'
import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: '.',
  testMatch: 'two-workers.spec.ts',
  workers: 1,
  timeout: 630_000,
  outputDir: process.env.HAI_COMPOSE_EVIDENCE
    ? join(process.env.HAI_COMPOSE_EVIDENCE, 'playwright')
    : undefined,
  use: {
    baseURL: process.env.HAI_AGENT_COMPOSE_URL,
    viewport: { width: 1440, height: 940 },
  },
})
