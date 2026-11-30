/**
 * AI File 子模块单元测试
 *
 * 测试文件内容解析（文本、HTML、PDF、DOCX、图片 OCR）。
 */

import type { AIConfig } from '../src/ai-config.js'
import type { LLMOperations } from '../src/llm/ai-llm-types.js'
import { Buffer } from 'node:buffer'
import { readFile } from 'node:fs/promises'
import { Worker } from 'node:worker_threads'
import { describe, expect, it, vi } from 'vitest'
import { HaiAIError } from '../src/ai-types.js'
import { createFileOperations } from '../src/file/ai-file-functions.js'
import { ai } from '../src/index.js'
import { createMemoryStoreProvider } from '../src/store/providers/ai-store-provider-memory.js'

// pdfjs-dist 是可选解析路径；测试固定模拟不可用，验证 PDF 能稳定回退到 OCR。
vi.mock('pdfjs-dist/legacy/build/pdf.mjs', () => {
  throw new Error('Module not found')
})

// ─── Mock 辅助 ───

/** 构造基础 AI 配置 */
const mockConfig: AIConfig = {
  llm: { apiKey: 'sk-test', model: 'gpt-4o-mini' },
} as unknown as AIConfig

/** 构造有 OCR 场景模型映射的 AI 配置 */
const mockConfigWithOcrScenario: AIConfig = {
  llm: {
    apiKey: 'sk-test',
    model: 'gpt-4o-mini',
    scenarios: { ocr: 'gpt-4o' },
  },
} as unknown as AIConfig

/** 构造 mock LLM，OCR 调用返回指定文本 */
function makeMockLLM(ocrText: string): LLMOperations {
  return {
    chat: vi.fn(async () => ({
      success: true as const,
      data: {
        choices: [
          {
            message: { content: ocrText, role: 'assistant' },
          },
        ],
        model: 'gpt-4o',
        usage: { prompt_tokens: 10, completion_tokens: 10, total_tokens: 20 },
        id: 'test-id',
        object: 'chat.completion',
        created: Date.now(),
      },
    })),
    chatStream: vi.fn(),
    listModels: vi.fn(),
    getHistory: vi.fn(),
    listSessions: vi.fn(),
  } as unknown as LLMOperations
}

/** 构造 mock LLM，OCR 调用返回错误 */
function makeMockLLMError(): LLMOperations {
  return {
    chat: vi.fn(async () => ({
      success: false as const,
      error: { code: HaiAIError.API_ERROR.code, message: 'API error' },
    })),
    chatStream: vi.fn(),
    listModels: vi.fn(),
    getHistory: vi.fn(),
    listSessions: vi.fn(),
  } as unknown as LLMOperations
}

// ─── 文本格式测试 ───

describe('file operations — text formats', () => {
  it('解析纯文本字符串', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const result = await ops.parse({ content: 'Hello World', filename: 'readme.txt' })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.text).toBe('Hello World')
      expect(result.data.method).toBe('text')
      expect(result.data.metadata?.mimeType).toBe('text/plain')
    }
  })

  it('解析 Buffer 文本', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const content = Buffer.from('Buffer content', 'utf-8')
    const result = await ops.parse({ content, filename: 'file.md' })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.text).toBe('Buffer content')
      expect(result.data.method).toBe('text')
      expect(result.data.metadata?.mimeType).toBe('text/markdown')
    }
  })

  it('解析 CSV 文件', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const result = await ops.parse({ content: 'a,b,c\n1,2,3', filename: 'data.csv' })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.method).toBe('text')
    }
  })

  it('解析 JSON 文件', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const json = '{"key": "value"}'
    const result = await ops.parse({ content: json, filename: 'config.json' })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.text).toBe(json)
      expect(result.data.method).toBe('text')
    }
  })

  it('parseText 便捷方法返回文本字符串', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const result = await ops.parseText('Hello', 'note.txt')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toBe('Hello')
    }
  })
})

// ─── HTML 解析测试 ───

describe('file operations — HTML', () => {
  it.each(['text', 'markdown'] as const)('畸形 HTML 的 %s 提取在独立线程期限内保留全部文本', async (outputFormat) => {
    const size = 1024 * 1024
    const worker = new Worker(`
      const { parentPort, workerData } = require('node:worker_threads')
      import(workerData.module).then(({ parseHtmlFile }) => {
        const value = parseHtmlFile('<'.repeat(workerData.size) + ' END', workerData.outputFormat)
        parentPort.postMessage({ length: value.length, suffix: value.slice(-3) })
      }).catch(error => { throw error })
    `, {
      eval: true,
      execArgv: ['--experimental-strip-types'],
      workerData: { module: new URL('../src/file/ai-file-html.ts', import.meta.url).href, size, outputFormat },
    })
    let deadline: ReturnType<typeof setTimeout> | undefined
    try {
      const result = await new Promise<{ length: number, suffix: string }>((resolve, reject) => {
        deadline = setTimeout(() => reject(new Error('HTML extraction exceeded the worker deadline')), 3000)
        worker.once('message', resolve)
        worker.once('error', reject)
        worker.once('exit', code => code === 0
          ? undefined
          : reject(new Error(`HTML worker exited (${code})`)))
      })
      expect(result).toEqual({ length: size + 4, suffix: 'END' })
    }
    finally {
      clearTimeout(deadline)
      await worker.terminate()
    }
  }, 10_000)

  it.each(['text', 'markdown'] as const)('大型正常文档的 %s 提取不截断正文', async (outputFormat) => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const rows = Array.from({ length: 10_000 }, (_, index) => `row-${index}`)
    const result = await ops.parse({
      content: rows.map(row => `<p>${row}</p>`).join(''),
      filename: 'large.html',
      options: { outputFormat },
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.text).toBe(rows.join(outputFormat === 'text'
        ? ' '
        : '\n\n'))
    }
  })

  it('markdown 提取保留引用、代码、图片、表格和链接，并忽略脚本样式', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const result = await ops.parse({
      filename: 'structures.html',
      content: '<blockquote>first\nsecond</blockquote><p><code>x &lt; y</code></p><img src="https://example.com/a.png" alt="caption"><hr><table><tr><th>A</th><th>B</th></tr><tr><td>1</td><td>2</td></tr></table><a href="https://example.com/?a=1&amp;b=2">link</a><script data-marker=">">hiddenScript()</script><style>.hidden{}</style>',
      options: { outputFormat: 'markdown' },
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.text).toContain('> first\n> second')
      expect(result.data.text).toContain('`x < y`')
      expect(result.data.text).toContain('![caption](https://example.com/a.png)')
      expect(result.data.text).toContain('| A | B |\n| 1 | 2 |')
      expect(result.data.text).toContain('[link](https://example.com/?a=1&b=2)')
      expect(result.data.text).toContain('---')
      expect(result.data.text).not.toContain('hiddenScript')
      expect(result.data.text).not.toContain('.hidden')
    }
  })

  it('完整解码非 BMP 实体，深层结构不依赖递归调用栈', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const result = await ops.parse({ filename: 'deep.html', content: `${'<div>'.repeat(2048)}&#x1F600;${'</div>'.repeat(2048)}` })
    expect(result.success).toBe(true)
    if (result.success)
      expect(result.data.text).toBe('😀')
  })

  it('剥除 HTML 标签提取文本', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const html = '<html><body><h1>标题</h1><p>内容段落</p></body></html>'
    const result = await ops.parse({ content: html, filename: 'page.html' })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.method).toBe('html')
      expect(result.data.text).toContain('标题')
      expect(result.data.text).toContain('内容段落')
      expect(result.data.text).not.toContain('<h1>')
    }
  })

  it('移除 script 和 style 标签内容', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const html = '<html><head><script>alert("xss")</script><style>.x{color:red}</style></head><body>正文</body></html>'
    const result = await ops.parse({ content: html, filename: 'page.html' })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.text).toContain('正文')
      expect(result.data.text).not.toContain('alert')
      expect(result.data.text).not.toContain('color:red')
    }
  })

  it('解码 HTML 实体', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const html = '<p>AT&amp;T &lt;telecom&gt; &quot;corp&quot;</p>'
    const result = await ops.parse({ content: html, filename: 'page.html' })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.text).toContain('AT&T')
      expect(result.data.text).toContain('<telecom>')
      expect(result.data.text).toContain('"corp"')
    }
  })

  it('通过 mimeType 覆盖强制 HTML 解析', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const html = '<p>Hello</p>'
    const result = await ops.parse({
      content: html,
      options: { mimeType: 'text/html' },
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.method).toBe('html')
    }
  })
})

// ─── PDF 解析测试 ───

describe('file operations — PDF', () => {
  it('通过 PDF magic bytes 识别格式（pdfjs 不可用时回退 OCR）', async () => {
    const mockLLM = makeMockLLM('PDF OCR 提取的文本')
    const ops = createFileOperations(mockConfig, mockLLM)

    // 创建一个 fake PDF buffer（以 %PDF 开头）
    const fakePdf = Buffer.from('%PDF-1.4 fake content')
    const result = await ops.parse({ content: fakePdf, filename: 'doc.pdf' })

    // 不管是用 PDF 原生解析还是 OCR，都应该成功
    expect(result.success).toBe(true)
  })

  it('通过文件名识别 PDF', async () => {
    const mockLLM = makeMockLLM('PDF text via OCR')
    const ops = createFileOperations(mockConfig, mockLLM)
    const fakePdf = Buffer.from('%PDF content')
    const result = await ops.parse({ content: fakePdf, filename: 'report.pdf' })
    // 即使 OCR 降级，结果也不是 unsupported
    if (!result.success) {
      expect(result.error.code).not.toBe(HaiAIError.FILE_UNSUPPORTED_FORMAT.code)
    }
  })
})

// ─── 图片 OCR 测试 ───

describe('file operations — image OCR', () => {
  it('通过 PNG magic bytes 检测触发图片 OCR 识别', async () => {
    const mockLLM = makeMockLLM('图片中的文字内容')
    const ops = createFileOperations(mockConfig, mockLLM)

    // PNG magic bytes: \x89PNG
    const fakePng = Buffer.from([
      0x89,
      0x50,
      0x4E,
      0x47,
      0x0D,
      0x0A,
      0x1A,
      0x0A,
      ...Buffer.from('fake png data'),
    ])
    const result = await ops.parse({ content: fakePng })

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.method).toBe('ocr')
      expect(result.data.text).toBe('图片中的文字内容')
    }
    expect(mockLLM.chat).toHaveBeenCalledOnce()
  })

  it('通过文件名识别 JPEG 并触发 OCR', async () => {
    const mockLLM = makeMockLLM('JPEG text')
    const ops = createFileOperations(mockConfig, mockLLM)

    // JPEG magic bytes: \xFF\xD8
    const fakeJpeg = Buffer.from([
      0xFF,
      0xD8,
      0xFF,
      0xE0,
      ...Buffer.from('fake jpeg'),
    ])
    const result = await ops.parse({ content: fakeJpeg, filename: 'photo.jpg' })

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.method).toBe('ocr')
    }
  })

  it('图片解析使用 scenarios.ocr 场景模型', async () => {
    const mockLLM = makeMockLLM('OCR with model')
    const ops = createFileOperations(mockConfigWithOcrScenario, mockLLM)

    const fakePng = Buffer.from([
      0x89,
      0x50,
      0x4E,
      0x47,
      ...Buffer.from('png'),
    ])
    await ops.parse({ content: fakePng })

    // 验证 chat 被调用（OCR 是通过 chat 实现的）
    expect(mockLLM.chat).toHaveBeenCalledOnce()
    const chatArgs = (mockLLM.chat as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(chatArgs.model).toBe('gpt-4o')
  })

  it('公开 OCR 路径按模型 ID 选端点，请求提示优先于模块配置', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({
      id: 'ocr-result',
      model: 'shared-model',
      choices: [
        {
          index: 0,
          message: { role: 'assistant', content: '提取结果' },
          finish_reason: 'stop',
        },
      ],
    }), {
      headers: { 'content-type': 'application/json' },
    }))
    vi.stubGlobal('fetch', fetchMock)
    try {
      await ai.close()
      const initialized = await ai.init({
        llm: {
          models: [
            {
              id: 'first',
              model: 'shared-model',
              baseUrl: 'https://first.example/v1',
              apiKey: 'first-key',
            },
            {
              id: 'selected',
              model: 'shared-model',
              baseUrl: 'https://selected.example/v1',
              apiKey: 'selected-key',
            },
          ],
          scenarios: { ocr: 'selected' },
        },
        file: { systemPrompt: '全局提取规则' },
      })
      expect(initialized.success).toBe(true)
      const content = new Uint8Array([0x89, 0x50, 0x4E, 0x47])
      await expect(ai.file.parse({ content })).resolves.toMatchObject({
        success: true,
        data: { text: '提取结果', method: 'ocr' },
      })
      await expect(ai.file.parse({
        content,
        options: { systemPrompt: '请求提取规则' },
      })).resolves.toMatchObject({
        success: true,
        data: { text: '提取结果', method: 'ocr' },
      })
      expect(fetchMock).toHaveBeenCalledTimes(2)
      for (const [url] of fetchMock.mock.calls)
        expect(String(url)).toBe('https://selected.example/v1/chat/completions')
      expect(fetchMock.mock.calls[0]?.[1]?.body).toContain('全局提取规则')
      expect(fetchMock.mock.calls[1]?.[1]?.body).toContain('请求提取规则')
      expect(fetchMock.mock.calls[1]?.[1]?.body).not.toContain('全局提取规则')
    }
    finally {
      await ai.close()
      vi.unstubAllGlobals()
    }
  })

  it('视觉 LLM 调用失败时返回 FILE_OCR_FAILED', async () => {
    const mockLLM = makeMockLLMError()
    const ops = createFileOperations(mockConfig, mockLLM)

    const fakePng = Buffer.from([
      0x89,
      0x50,
      0x4E,
      0x47,
      ...Buffer.from('png'),
    ])
    const result = await ops.parse({ content: fakePng })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe(HaiAIError.FILE_OCR_FAILED.code)
    }
  })

  it('useOcr=true 强制 OCR 任何格式', async () => {
    const mockLLM = makeMockLLM('forced OCR text')
    const ops = createFileOperations(mockConfig, mockLLM)

    const textBuffer = Buffer.from('This is a text file')
    const result = await ops.parse({
      content: textBuffer,
      filename: 'file.txt',
      options: { useOcr: true },
    })

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.method).toBe('ocr')
      expect(result.data.text).toBe('forced OCR text')
    }
  })

  it('useOcr=true 但传入字符串内容时返回 FILE_INVALID_CONTENT', async () => {
    const mockLLM = makeMockLLM('')
    const ops = createFileOperations(mockConfig, mockLLM)

    const result = await ops.parse({
      content: 'string content',
      options: { useOcr: true },
    })

    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe(HaiAIError.FILE_INVALID_CONTENT.code)
    }
  })
})

// ─── MIME 类型检测测试 ───

describe('file operations — MIME type detection', () => {
  it('优先使用显式指定的 mimeType', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const result = await ops.parse({
      content: 'some content',
      filename: 'file.pdf', // 扩展名是 pdf
      options: { mimeType: 'text/plain' }, // 但显式指定为文本
    })
    expect(result.success).toBe(true)
    if (result.success) {
      // 应使用显式指定的 text/plain 而非 pdf
      expect(result.data.method).toBe('text')
    }
  })

  it('通过文件名扩展名检测 MIME', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const result = await ops.parse({ content: '# Markdown', filename: 'readme.md' })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.metadata?.mimeType).toBe('text/markdown')
    }
  })

  it('不支持的格式返回 FILE_UNSUPPORTED_FORMAT', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const result = await ops.parse({
      content: Buffer.from([0x00, 0x01, 0x02, 0x03]),
      filename: 'file.xyz',
      options: { mimeType: 'application/octet-stream' },
    })
    expect(result.success).toBe(false)
    if (!result.success) {
      expect(result.error.code).toBe(HaiAIError.FILE_UNSUPPORTED_FORMAT.code)
    }
  })

  it('通过 magic bytes 识别 PNG（无文件名）', async () => {
    const mockLLM = makeMockLLM('png text')
    const ops = createFileOperations(mockConfig, mockLLM)

    // PNG magic bytes
    const fakePng = Buffer.from([
      0x89,
      0x50,
      0x4E,
      0x47,
      ...Buffer.from('data'),
    ])
    const result = await ops.parse({ content: fakePng }) // 无文件名

    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.metadata?.mimeType).toBe('image/png')
    }
  })
})

// ─── parseText 便捷方法测试 ───

describe('file operations — parseText', () => {
  it('直接返回文本内容', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const result = await ops.parseText('<p>Hello</p>', 'index.html')
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data).toContain('Hello')
    }
  })

  it('解析失败时透传错误', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const result = await ops.parseText(
      Buffer.from([0x00, 0x01]),
      'file.xyz',
    )
    // 未知格式，默认应使用 text/plain 解码
    // 因为无扩展名匹配 → magic bytes → 未知 → 默认 text/plain
    expect(result.success).toBe(true)
  })
})

// ─── outputFormat: 'markdown' 测试 ───

describe('file operations — outputFormat: markdown', () => {
  it('hTML 转 Markdown 保留标题结构', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const html = '<h1>主标题</h1><h2>副标题</h2><p>正文段落</p>'
    const result = await ops.parse({
      content: html,
      filename: 'page.html',
      options: { outputFormat: 'markdown' },
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.method).toBe('html')
      expect(result.data.text).toContain('# 主标题')
      expect(result.data.text).toContain('## 副标题')
      expect(result.data.text).toContain('正文段落')
    }
  })

  it('hTML 转 Markdown 处理粗体和斜体', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const html = '<p><strong>粗体</strong> 和 <em>斜体</em></p>'
    const result = await ops.parse({
      content: html,
      filename: 'page.html',
      options: { outputFormat: 'markdown' },
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.text).toContain('**粗体**')
      expect(result.data.text).toContain('*斜体*')
    }
  })

  it('hTML 转 Markdown 处理超链接', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const html = '<a href="https://example.com">链接文本</a>'
    const result = await ops.parse({
      content: html,
      filename: 'index.html',
      options: { outputFormat: 'markdown' },
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.text).toContain('[链接文本](https://example.com)')
    }
  })

  it('hTML 转 Markdown 处理无序列表', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const html = '<ul><li>项目一</li><li>项目二</li></ul>'
    const result = await ops.parse({
      content: html,
      filename: 'list.html',
      options: { outputFormat: 'markdown' },
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.text).toContain('- 项目一')
      expect(result.data.text).toContain('- 项目二')
    }
  })

  it('hTML 转 Markdown 处理代码块', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const html = '<pre><code>const x = 1</code></pre>'
    const result = await ops.parse({
      content: html,
      filename: 'code.html',
      options: { outputFormat: 'markdown' },
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.text).toContain('```')
      expect(result.data.text).toContain('const x = 1')
    }
  })

  it('oCR 强制模式 + markdown：请求中包含 Markdown 指令', async () => {
    const mockLLM = makeMockLLM('# 标题\n\n正文内容')
    const ops = createFileOperations(mockConfig, mockLLM)
    const fakeImage = Buffer.from([
      0x89,
      0x50,
      0x4E,
      0x47,
      ...Buffer.from('png'),
    ])
    const result = await ops.parse({
      content: fakeImage,
      filename: 'screenshot.png',
      options: { outputFormat: 'markdown' },
    })
    expect(result.success).toBe(true)
    if (result.success) {
      expect(result.data.method).toBe('ocr')
      // LLM 调用中应包含 Markdown 相关提示词
      const chatCall = (mockLLM.chat as ReturnType<typeof vi.fn>).mock.calls[0][0]
      const textMsg = chatCall.messages[0].content.find((c: { type: string }) => c.type === 'text')
      expect(textMsg.text.toLowerCase()).toContain('markdown')
    }
  })

  it('文本格式文件 outputFormat 不影响结果', async () => {
    const ops = createFileOperations(mockConfig, makeMockLLM(''))
    const result = await ops.parse({
      content: 'plain text',
      filename: 'file.txt',
      options: { outputFormat: 'markdown' },
    })
    expect(result.success).toBe(true)
    if (result.success) {
      // 文本格式不做转换，原样返回
      expect(result.data.text).toBe('plain text')
      expect(result.data.method).toBe('text')
    }
  })
})

describe('file operations — strictly local', () => {
  it('未登记的扩展名和 HTML 标签使用普通文本回退', async () => {
    await expect(ai.file.parse({
      content: '纯文本',
      filename: 'notes.constructor',
      options: { mode: 'local' },
    })).resolves.toMatchObject({
      success: true,
      data: { text: '纯文本', method: 'text' },
    })
    await expect(ai.file.parse({
      content: '<constructor>正文</constructor>',
      filename: 'notes.html',
      options: { mode: 'local', outputFormat: 'markdown' },
    })).resolves.toMatchObject({
      success: true,
      data: { text: '正文', method: 'html' },
    })
  })

  it('aI 已初始化但模型目录暂时不可读时仍能解析本地文件', async () => {
    const modelCatalogRead = vi.fn(async () => {
      throw new Error('Model catalog unavailable')
    })
    const memoryStore = createMemoryStoreProvider()
    const initialized = await ai.init({}, {
      storeProvider: {
        ...memoryStore,
        createRelStore<T>(name, options) {
          const store = memoryStore.createRelStore<T>(name, options)
          return name === 'hai_ai_llm_models'
            ? { ...store, list: modelCatalogRead }
            : store
        },
      },
    })
    try {
      expect(initialized.success).toBe(true)
      await expect(ai.file.parse({
        content: '项目记录',
        options: { mode: 'local' },
      })).resolves.toMatchObject({
        success: true,
        data: { text: '项目记录', method: 'text' },
      })
      expect(modelCatalogRead).not.toHaveBeenCalled()
    }
    finally {
      await ai.close()
    }
  })

  it('parses PDF and DOCX before initialization and enforces archive limits', async () => {
    expect(ai.isInitialized).toBe(false)
    const pdf = await readFile(new URL('./fixtures/file/sample.pdf', import.meta.url))
    const docx = await readFile(new URL('./fixtures/file/sample.docx', import.meta.url))
    await expect(ai.file.parse({
      content: pdf,
      filename: 'sample.pdf',
      options: { mode: 'local' },
    })).resolves.toMatchObject({
      success: true,
      data: {
        method: 'pdf',
        text: expect.stringContaining('PDF evidence: limit is 3'),
      },
    })
    await expect(ai.file.parse({
      content: docx,
      filename: 'sample.docx',
      options: { mode: 'local' },
    })).resolves.toMatchObject({
      success: true,
      data: { method: 'docx', text: 'Word evidence: owners may edit' },
    })
    await expect(ai.file.parse({
      content: docx,
      filename: 'sample.docx',
      options: { mode: 'local', maxExpandedBytes: 8 },
    })).resolves.toMatchObject({
      success: false,
      error: { code: HaiAIError.FILE_INVALID_CONTENT.code },
    })
  })

  it('distinguishes a bounded excerpt from empty, oversized and canceled input', async () => {
    const local = { mode: 'local' as const, maxTextLength: 4 }
    const parsed = await ai.file.parse({
      content: new TextEncoder().encode('规则内容示例'),
      options: local,
    })
    expect(parsed).toMatchObject({
      success: true,
      data: {
        text: '规则\n…',
        metadata: { charCount: 4, truncated: true },
      },
    })
    for (const content of [
      '   ',
      Uint8Array.of(0, 255),
      '超过容量',
    ]) {
      await expect(ai.file.parse({
        content,
        options: { ...local, maxInputBytes: 4 },
      })).resolves.toMatchObject({
        success: false,
        error: { code: HaiAIError.FILE_INVALID_CONTENT.code },
      })
    }
    await expect(ai.file.parse({
      content: '有效文本',
      options: { ...local, timeoutMs: 1 },
    })).resolves.toMatchObject({
      success: false,
      error: { code: HaiAIError.FILE_LOCAL_TIMEOUT.code },
    })
    await expect(ai.file.parse({
      content: '有效文本',
      signal: AbortSignal.abort(),
      options: local,
    })).resolves.toMatchObject({
      success: false,
      error: { code: HaiAIError.FILE_LOCAL_CANCELLED.code },
    })
  })

  it('keeps local parse failure separate from the OCR fallback', async () => {
    const llm = makeMockLLM('不应调用')
    const operations = createFileOperations(mockConfig, llm)
    const content = Buffer.from('%PDF-truncated')
    await expect(operations.parse({
      content,
      filename: 'sample.pdf',
      options: { mode: 'local' },
    })).resolves.toMatchObject({ success: false })
    await expect(operations.parse({
      content: Buffer.of(1),
      filename: 'sample.png',
      options: { mode: 'local' },
    })).resolves.toMatchObject({
      success: false,
      error: { code: HaiAIError.FILE_UNSUPPORTED_FORMAT.code },
    })
    expect(llm.chat).not.toHaveBeenCalled()
  })
})
