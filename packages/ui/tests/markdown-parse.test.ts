/**
 * =============================================================================
 * @h-ai/ui - Markdown 解析工具测试
 * =============================================================================
 * 覆盖 markdown-parse.ts 中的 parseMarkdown 函数：
 * - 基础 Markdown 渲染
 * - 代码块高亮与复制按钮
 * - XSS 防护（原始 HTML 转义、链接协议、图片协议）
 * - 表格渲染
 * - 空值与边界处理
 * =============================================================================
 */

import { ui } from '@h-ai/ui'
import { describe, expect, it } from 'vitest'

// =============================================================================
// 基础渲染
// =============================================================================

describe('parseMarkdown - 基础渲染', () => {
  it('安全 HTML 保留文本实体的一层含义，配置代码可读且编码标签不会变成活动内容', () => {
    const html = ui.parseMarkdown('<p><code>start: &#39;22:00&#39;; &lt;img src=x onerror=evil()&gt;; &amp;; &amp;lt;; &#x1f4c4;; A & B</code></p>', { allowHtmlTags: true })
    expect(html).toContain('start: &#39;22:00&#39;')
    expect(html).not.toContain('&amp;#39;')
    expect(html).toContain('&lt;img src=x onerror=evil()&gt;')
    expect(html).not.toContain('<img')
    expect(html).toContain('&amp;; &amp;lt;; &#x1f4c4;; A &amp; B')
  })

  it('应该解析标题', () => {
    const html = ui.parseMarkdown('# Hello')
    expect(html).toContain('<h1>')
    expect(html).toContain('Hello')
  })

  it('应该解析段落', () => {
    const html = ui.parseMarkdown('Hello world')
    expect(html).toContain('<p>')
    expect(html).toContain('Hello world')
  })

  it('应该解析加粗与斜体', () => {
    const html = ui.parseMarkdown('**bold** and *italic*')
    expect(html).toContain('<strong>bold</strong>')
    expect(html).toContain('<em>italic</em>')
  })

  it('应该解析无序列表', () => {
    const html = ui.parseMarkdown('- item1\n- item2')
    expect(html).toContain('<li>')
    expect(html).toContain('item1')
    expect(html).toContain('item2')
  })

  it('breaks 默认为 true，换行转 <br>', () => {
    const html = ui.parseMarkdown('line1\nline2')
    expect(html).toContain('<br>')
  })

  it('breaks 为 false 时，换行不转 <br>', () => {
    const html = ui.parseMarkdown('line1\nline2', { breaks: false })
    expect(html).not.toContain('<br>')
  })

  it('应该解析编辑器扩展的下划线和高亮语法', () => {
    const html = ui.parseMarkdown('++underline++ and ==highlight==')
    expect(html).toContain('<u>underline</u>')
    expect(html).toContain('<mark>highlight</mark>')
  })

  it.each(['++', '=='])('未闭合 %s 和长反斜线按普通内容处理', (marker) => {
    const start = performance.now()
    const html = ui.parseMarkdown(`${marker}${'\\'.repeat(4096)}`)
    expect(html).not.toContain('<u>')
    expect(html).not.toContain('<mark>')
    expect(html).toContain(marker)
    expect(performance.now() - start).toBeLessThan(2000)
  })

  it('有效格式内容中的转义符仍按 Markdown 解析', () => {
    const html = ui.parseMarkdown('++escaped \\+ plus++ and ==escaped \\= equals==')
    expect(html).toContain('<u>escaped + plus</u>')
    expect(html).toContain('<mark>escaped = equals</mark>')
  })

  it('应该解析编辑器扩展的颜色和对齐标签', () => {
    const html = ui.parseMarkdown(
      '<hai-align value="center">\nHello <hai-span color="#2563eb" bg="#dbeafe">world</hai-span>\n</hai-align>',
    )

    expect(html).toContain('data-hai-align="center"')
    expect(html).toContain('text-align:center')
    expect(html).toContain('color:#2563eb')
    expect(html).toContain('background-color:#dbeafe')
    expect(html).toContain('data-hai-color="#2563eb"')
    expect(html).toContain('data-hai-bg="#dbeafe"')
  })

  it('应该在列表项中解析 hai-span 标签', () => {
    const html = ui.parseMarkdown(
      '- JavaScript: <hai-span bg="#ffedd5" color="#15803d">模块化开发</hai-span>',
    )

    expect(html).toContain('<li>')
    expect(html).toContain('JavaScript:')
    expect(html).toContain('color:#15803d')
    expect(html).toContain('background-color:#ffedd5')
  })

  it('应该解析包裹链接的 hai-span 标签', () => {
    const html = ui.parseMarkdown(
      'Hello <hai-span color="#15803d" bg="#ffedd5">[world](https://example.com)</hai-span>',
    )

    expect(html).toContain('data-hai-color="#15803d"')
    expect(html).toContain('data-hai-bg="#ffedd5"')
    expect(html).toContain('href="https://example.com"')
    expect(html).toContain('>world</a>')
  })

  it('allowHtmlTags 开启时应该解析安全 HTML 标签并过滤危险属性', () => {
    const html = ui.parseMarkdown(
      '支持 <b onclick="evil()">bold</b> 与 <a href="https://example.com" onclick="evil()">link</a>',
      { allowHtmlTags: true },
    )

    expect(html).toContain('<b>bold</b>')
    expect(html).toContain('href="https://example.com"')
    expect(html).toContain('target="_blank"')
    expect(html).not.toContain('onclick=')
  })

  it('原始图片保留安全尺寸以避免布局跳变，拒绝非法尺寸和脚本属性', () => {
    const html = ui.parseMarkdown('<img src="/guide.png" width="1280" height="720" onerror="evil()" style="position:fixed">', { allowHtmlTags: true })
    expect(html).toContain('width="1280"')
    expect(html).toContain('height="720"')
    expect(html).toContain('loading="lazy"')
    expect(html).not.toMatch(/onerror|position:fixed/)
    for (const invalid of [
      '0',
      '-1',
      '100%',
      '12.5',
      '100000',
      '1e3',
      '1 onload=evil()',
    ]) {
      const rejected = ui.parseMarkdown(`<img src="/guide.png" width="${invalid}" height="${invalid}">`, { allowHtmlTags: true })
      expect(rejected, invalid).not.toMatch(/\b(?:width|height)=/)
    }
  })
})

// =============================================================================
// 代码块
// =============================================================================

describe('parseMarkdown - 代码块', () => {
  it('已转成 HTML 的配置代码仍高亮并能复制，输入样式和事件不会进入页面', () => {
    const source = '<p onclick="evil()">示例</p><pre style="background:url(javascript:evil())"><code class="language-yaml" onclick="evil()">start: &#39;22:00&#39;\ntext: &lt;img src=x onerror=evil()&gt;\nliteral: &amp;lt;</code></pre><script>evil()</script>'
    const html = ui.parseMarkdown(source, { allowHtmlTags: true })
    expect(html).toContain('hai-md-code-block')
    expect(html).toContain('data-copy-code')
    expect(html).toContain('language-yaml')
    expect(html).toMatch(/<span[^>]*style="[^"]*color:/)
    expect(html).not.toContain('<script>')
    expect(html).not.toContain('<img')
    expect(html).not.toContain('onclick=')
    expect(html).not.toContain('background:url')
    const disabled = ui.parseMarkdown(source, { allowHtmlTags: true, enableHighlight: false, showCopyButton: false })
    expect(disabled).toContain('literal: &amp;lt;')
    expect(disabled).not.toContain('data-copy-code')
    expect(disabled).not.toMatch(/<span[^>]*style="[^"]*color:/)
    expect(ui.parseMarkdown(source)).not.toContain('<pre')
  })

  it.each([
    ['c++', 'cpp', 'template<typename T> T square(T x) { return x * x; }'],
    ['rb', 'ruby', 'def greet(name)\n  puts name\nend'],
    ['js', 'javascript', 'const value = 42'],
    ['zsh', 'shellscript', 'echo "hello"'],
  ])('按需加载 %s 及其依赖，别名与完整语言名渲染一致', (alias, language, code) => {
    expect(ui.isLanguageSupported(alias)).toBe(true)
    const highlighted = ui.highlightCode(code, alias)
    expect(highlighted).toContain('--hai-hl-')
    expect(highlighted).toBe(ui.highlightCode(code, language))
  })

  it.each([
    ['powershell', '$env:PUBLIC_BASE_PATH = \'/portal\'\npnpm.cmd build'],
    ['dotenv', 'HAI_CORE_ENV=production'],
    ['nginx', 'location /portal/ { proxy_pass http://backend; }'],
    ['dockerfile', 'FROM node:22-alpine\nWORKDIR /app'],
  ])('部署说明中的 %s 代码有语法颜色且保留复制内容', (language, code) => {
    const html = ui.parseMarkdown(`\`\`\`${language}\n${code}\n\`\`\``)
    expect(html).toContain(`language-${language}`)
    expect(html).toMatch(/<span[^>]*style="[^"]*color:/)
    expect(html).toContain('hai-md-code-block')
  })

  it('应该渲染代码块容器', () => {
    const html = ui.parseMarkdown('```js\nconst x = 1\n```')
    expect(html).toContain('hai-md-code-block')
    expect(html).toContain('hai-md-code-header')
    expect(html).toContain('<pre><code')
  })

  it('应该显示语言标签', () => {
    const html = ui.parseMarkdown('```typescript\nconst x: number = 1\n```')
    expect(html).toContain('hai-md-code-lang')
    expect(html).toContain('typescript')
  })

  it('应该显示复制按钮（默认）', () => {
    const html = ui.parseMarkdown('```js\ncode\n```')
    expect(html).toContain('hai-md-copy-btn')
    expect(html).toContain('data-copy-code')
  })

  it('showCopyButton 为 false 时不显示复制按钮', () => {
    const html = ui.parseMarkdown('```js\ncode\n```', { showCopyButton: false })
    expect(html).not.toContain('hai-md-copy-btn')
  })

  it('enableHighlight 为 false 时不高亮', () => {
    const html = ui.parseMarkdown('```js\nconst x = 1\n```', { enableHighlight: false })
    // 无高亮时代码应被转义，不含 shiki token spans
    expect(html).toContain('const x = 1')
    expect(html).not.toContain('--hai-hl-')
  })

  it('无语言标识的代码块也应正常渲染', () => {
    const html = ui.parseMarkdown('```\nplain code\n```')
    expect(html).toContain('hai-md-code-block')
    expect(html).toContain('<pre><code')
  })

  it('单行 JSON 代码块展示为两空格缩进多行，仅影响展示文本', () => {
    const html = ui.parseMarkdown('```json\n{"a":1,"b":[2,3]}\n```', { enableHighlight: false })
    expect(html).toContain('{\n  &quot;a&quot;: 1,\n  &quot;b&quot;: [\n    2,\n    3\n  ]\n}')
  })

  it('格式化后的单行 JSON 按多行渲染行结构', () => {
    const html = ui.parseMarkdown('```json\n{"a":1}\n```')
    expect((html.match(/class="line"/g) ?? []).length).toBe(3)
  })

  it('非法 JSON、多行原文与其他语言的单行代码保持原文', () => {
    const invalid = ui.parseMarkdown('```json\n{not json}\n```', { enableHighlight: false })
    expect(invalid).toContain('{not json}')

    // 多行且带非常规缩进的 JSON 不做归一化，保持作者原文。
    const multiline = ui.parseMarkdown('```json\n{\n     "a":1\n}\n```', { enableHighlight: false })
    expect(multiline).toContain('{\n     &quot;a&quot;:1\n}')

    const script = ui.parseMarkdown('```js\nconst a=1\n```', { enableHighlight: false })
    expect(script).toContain('const a=1')
  })

  it('深层、超长或缩进后过大的 JSON 保留原文，字符串内的括号不计入深度', () => {
    const render = (source: string) => ui.parseMarkdown(['```json', source, '```'].join('\n'), { enableHighlight: false })
    const nested = (depth: number, value: string) => '['.repeat(depth) + value + ']'.repeat(depth)
    for (const source of [
      nested(65, '0'),
      nested(1, `${'0,'.repeat(32768)}1`),
      nested(50, `${'0,'.repeat(3000)}1`),
    ])
      expect(render(source)).toContain(source)

    const brackets = '['.repeat(100)
    expect(render(JSON.stringify([brackets]))).toContain(`[\n  &quot;${brackets}&quot;\n]`)
  })

  it('保留重复键、负零和有意使用的转义写法', () => {
    const source = '{"x":1,"x":-0,"v":"\\u0061"}'
    const html = ui.parseMarkdown(['```json', source, '```'].join('\n'), { enableHighlight: false })
    expect(html).toContain(source.replaceAll('"', '&quot;'))
  })

  it('格式化会改写字面量的单行 JSON 放弃格式化，避免精度或溢出失真', () => {
    const big = ui.parseMarkdown('```json\n{"id":1234567890123456789}\n```', { enableHighlight: false })
    expect(big).toContain('1234567890123456789')
    expect(big).not.toContain('1234567890123456800')

    const overflow = ui.parseMarkdown('```json\n{"v":1e999}\n```', { enableHighlight: false })
    expect(overflow).toContain('1e999')
    expect(overflow).not.toContain('null')
  })
})

// =============================================================================
// XSS 防护
// =============================================================================

describe('parseMarkdown - XSS 防护', () => {
  it('应该转义原始 HTML 标签', () => {
    const html = ui.parseMarkdown('<script>alert("xss")</script>')
    expect(html).not.toContain('<script>')
    expect(html).toContain('&lt;script&gt;')
  })

  it('应该转义 <img onerror> 攻击', () => {
    const html = ui.parseMarkdown('<img src=x onerror=alert(1)>')
    // 原始 HTML 已被转义，不会以可执行标签形式存在
    expect(html).not.toContain('<img ')
    expect(html).toContain('&lt;img')
  })

  it('应该转义 <iframe> 标签', () => {
    const html = ui.parseMarkdown('<iframe src="http://evil.com"></iframe>')
    expect(html).not.toContain('<iframe')
    expect(html).toContain('&lt;iframe')
  })

  it('allowHtmlTags 开启时仍应转义危险标签', () => {
    const html = ui.parseMarkdown('<script>alert("xss")</script> <b>safe</b>', {
      allowHtmlTags: true,
    })

    expect(html).toContain('&lt;script&gt;')
    expect(html).toContain('<b>safe</b>')
  })

  it('应该阻止 javascript: 协议链接', () => {
    const html = ui.parseMarkdown('[click](javascript:alert(1))')
    expect(html).toContain('href=""')
    expect(html).not.toContain('javascript:')
  })

  it('应该允许安全链接协议', () => {
    const html = ui.parseMarkdown('[http](https://example.com) [mail](mailto:a@b.com) [anchor](#id) [relative](/path)')
    expect(html).toContain('href="https://example.com"')
    expect(html).toContain('href="mailto:a@b.com"')
    expect(html).toContain('href="#id"')
    expect(html).toContain('href="/path"')
  })

  it('外部链接应添加 target="_blank" 和 noopener', () => {
    const html = ui.parseMarkdown('[link](https://example.com)')
    expect(html).toContain('target="_blank"')
    expect(html).toContain('rel="noopener noreferrer"')
  })

  it('内部链接不应添加 target="_blank"', () => {
    const html = ui.parseMarkdown('[link](/path)')
    expect(html).not.toContain('target="_blank"')
  })

  it('应该阻止危险图片协议', () => {
    const html = ui.parseMarkdown('![img](javascript:alert(1))')
    expect(html).toContain('src=""')
    expect(html).not.toContain('javascript:')
  })

  it('应该允许安全图片协议', () => {
    const html = ui.parseMarkdown('![img](https://example.com/img.png)')
    expect(html).toContain('src="https://example.com/img.png"')
  })

  it('应该允许 data:image/ 图片', () => {
    const html = ui.parseMarkdown('![img](data:image/png;base64,abc)')
    expect(html).toContain('src="data:image/png;base64,abc"')
  })

  it('图片应添加 loading="lazy"', () => {
    const html = ui.parseMarkdown('![img](https://example.com/img.png)')
    expect(html).toContain('loading="lazy"')
  })

  it('图片应有 alt 属性', () => {
    const html = ui.parseMarkdown('![alt text](https://example.com/img.png)')
    expect(html).toContain('alt="alt text"')
  })
})

// =============================================================================
// 表格
// =============================================================================

describe('parseMarkdown - 表格', () => {
  it('应该渲染表格并包含响应式容器', () => {
    const md = '| A | B |\n| --- | --- |\n| 1 | 2 |'
    const html = ui.parseMarkdown(md)
    expect(html).toContain('hai-md-table-wrap')
    expect(html).toContain('<table>')
    expect(html).toContain('<th title="A">')
    expect(html).toContain('<td title="1">')
  })

  it('adds title attributes to table cells', () => {
    const md = '| A | B |\n| --- | --- |\n| long cell | value "quoted" |'
    const html = ui.parseMarkdown(md)
    expect(html).toContain('<th title="A">')
    expect(html).toContain('<td title="long cell">')
    expect(html).toContain('<td title="value &quot;quoted&quot;">')
  })
})

// =============================================================================
// 空值与边界
// =============================================================================

describe('parseMarkdown - 边界处理', () => {
  it('空字符串应返回空字符串', () => {
    expect(ui.parseMarkdown('')).toBe('')
  })

  it('undefined-like 空值应返回空字符串', () => {
    // @ts-expect-error 测试非法输入
    expect(ui.parseMarkdown(undefined)).toBe('')
    // @ts-expect-error 测试非法输入
    expect(ui.parseMarkdown(null)).toBe('')
  })

  it('纯空白应正常解析', () => {
    const html = ui.parseMarkdown('   ')
    expect(typeof html).toBe('string')
  })

  it('不同 options 应触发实例重建', () => {
    const html1 = ui.parseMarkdown('```js\ncode\n```', { showCopyButton: true })
    const html2 = ui.parseMarkdown('```js\ncode\n```', { showCopyButton: false })
    expect(html1).toContain('hai-md-copy-btn')
    expect(html2).not.toContain('hai-md-copy-btn')
  })
})

it('applies the opted-in image policy to Markdown and sanitized HTML', () => {
  const source = '![图](https://example.invalid/pic.png) <img src="/guide.png" alt="指南">'
  expect(ui.parseMarkdown(source, { allowHtmlTags: true })).toContain('src="https://example.invalid/pic.png"')
  const html = ui.parseMarkdown(source, { allowHtmlTags: true, remoteImages: false })
  expect(html).toContain('图</span>')
  expect(html).toContain('指南</span>')
  expect(html).not.toContain('<img')
  expect(ui.parseMarkdown(source, { allowHtmlTags: true })).toContain('src="/guide.png"')
})
