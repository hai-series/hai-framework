/**
 * @h-ai/ai — 构建配置
 *
 * 入口说明：
 * - `index`        ：Node.js 主入口，包含 LLM Provider、MCP Server、工具、流处理等全部功能
 * - `browser`       ：浏览器条件入口，仅导出配置/类型/Audio WebSocket 客户端（不含 OpenAI SDK 和 MCP 依赖）
 * - `client/index`  ：独立客户端子路径入口（`@h-ai/ai/client`），供前端直接导入
 */

import { defineConfig } from 'tsup'
import { baseConfig } from '../tsup.base'

export default defineConfig({
  ...baseConfig,
  entry: {
    'index': 'src/index.ts',
    'browser': 'src/ai-index.browser.ts',
    'client/index': 'src/client/index.ts',
    'ai-file-worker': 'src/file/ai-file-worker.ts',
    'ai-video-archive-worker': 'src/tools/ai-video-archive-worker.ts',
  },
  external: [
    '@h-ai/core',
    '@h-ai/vecdb',
    '@h-ai/reldb',
    '@h-ai/datapipe',
    '@h-ai/tools',
    '@h-ai/tools-runner',
    'fflate',
    'mammoth',
    'pdfjs-dist',
    'openai',
    'nanoid',
    '@modelcontextprotocol/sdk',
    '@a2a-js/sdk',
    '@agentclientprotocol/sdk',
    '@lancedb/lancedb',
    'undici',
    'ws',
    'yauzl',
    'zod',
  ],
})
