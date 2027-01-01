/**
 * =============================================================================
 * hai Mobile App - Vite 配置
 * =============================================================================
 */

import process from 'node:process'
import { core } from '@h-ai/core'
import { crypto } from '@h-ai/crypto'
import { ui } from '@h-ai/ui/auto-import'
import { haiClientBuild, haiOptimizeExclude, haiPrebundledDeps } from '@h-ai/ui/vite'
import { paraglideVitePlugin } from '@inlang/paraglide-js'
import adapter from '@sveltejs/adapter-static'
import { sveltekit } from '@sveltejs/kit/vite'
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'
import { publicRuntimeConfig } from '../../packages/cli/templates/shared/vite-runtime-config.js'

export default defineConfig(({ mode, command }) => {
  const envResult = command === 'build'
    ? { success: true as const, data: {} as Record<string, string> }
    : core.config.loadEnvFiles({
        mode,
        envDir: process.cwd(),
      })
  if (!envResult.success)
    throw new Error(envResult.error.message)
  const env = envResult.data
  Object.assign(process.env, env)
  const apiProxy = { target: process.env.SERVICE_BASE_URL || 'http://127.0.0.1:3000', changeOrigin: true, ws: true }
  const exchangePath = process.env.PUBLIC_API_KEY_EXCHANGE_PATH
  const proxy = {
    '/api': apiProxy,
    ...(crypto.transport.isKeyExchangePath(exchangePath)
      ? { [exchangePath]: apiProxy }
      : {}),
  }

  return {
    server: {
      port: 5175,
      proxy,
      // Android 容器的依赖缓存和安装包不参与开发服务器的热更新。
      watch: {
        ignored: ['**/.hai/build/**'],
      },
    },
    preview: { port: 5175, proxy },
    envDir: false,
    envPrefix: ['VITE_', 'PUBLIC_'],
    plugins: [
      publicRuntimeConfig({ apiBase: process.env.PUBLIC_API_BASE, apiTransport: process.env.PUBLIC_API_TRANSPORT, apiKeyExchangePath: process.env.PUBLIC_API_KEY_EXCHANGE_PATH }),
      sveltekit({
        preprocess: [
          vitePreprocess(),
          ui.autoImport(),
        ],
        compilerOptions: {
          runes: true,
        },
        env: { dir: './.svelte-kit' },
        adapter: adapter({
          pages: 'build',
          assets: 'build',
        }),
        paths: { relative: false },
      }),
      tailwindcss(),
      paraglideVitePlugin({
        // 共享物理消息产物供独立 Vitest/Node 工具读取。
        outputStructure: 'message-modules',
        project: './project.inlang',
        outdir: './src/lib/paraglide',
        strategy: ['cookie', 'baseLocale'],
      }),
    ],
    environments: {
      client: { build: haiClientBuild },
    },
    optimizeDeps: {
      // @h-ai/ui 与 bits-ui 含 .svelte 源码，交给 vite-plugin-svelte 处理；
      // @internationalized/date 须与 bits-ui 同为原始副本，避免 "Unknown date type"。
      exclude: ['@h-ai/ui', ...haiOptimizeExclude],
      // 提前预打包 @h-ai/* 框架的重型纯 JS 依赖，避免首次进入业务路由时
      // 触发 Vite 依赖再优化与整页刷新（参见 @h-ai/ui/vite）。
      include: [...haiPrebundledDeps],
    },
  }
})
