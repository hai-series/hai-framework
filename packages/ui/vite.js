/**
 * @h-ai/ui - Vite 优化配置
 *
 * 开发服务器预打包常用依赖，避免首次访问功能页时重新优化并刷新页面。
 * 应用通过 environments.client.build 使用生产分块配置，服务端仍由适配器构建。
 */

/**
 * hai 框架在开发态需要提前预打包的纯 JS 依赖清单。
 *
 * 这些依赖经由 @h-ai/ui 等框架包间接引入（如语法高亮、Mermaid、PDF、加密传输等），
 * 若延迟到首次进入业务路由时才被 Vite 依赖优化器发现，会触发整页刷新。
 * shiki 语言列表需与 `src/lib/components/scenes/ai/highlight.ts` 保持一致。
 *
 * @type {readonly string[]}
 */
export const haiPrebundledDeps = Object.freeze([
  // ─── 语法高亮（shiki 核心 + 引擎 + 语言定义） ───
  '@shikijs/langs/c',
  '@shikijs/langs/cpp-macro',
  '@shikijs/langs/csharp',
  '@shikijs/langs/css',
  '@shikijs/langs/diff',
  '@shikijs/langs/dockerfile',
  '@shikijs/langs/dotenv',
  '@shikijs/langs/go',
  '@shikijs/langs/graphql',
  '@shikijs/langs/haml',
  '@shikijs/langs/html',
  '@shikijs/langs/ini',
  '@shikijs/langs/java',
  '@shikijs/langs/javascript',
  '@shikijs/langs/json',
  '@shikijs/langs/kotlin',
  '@shikijs/langs/lua',
  '@shikijs/langs/markdown',
  '@shikijs/langs/nginx',
  '@shikijs/langs/php',
  '@shikijs/langs/powershell',
  '@shikijs/langs/python',
  '@shikijs/langs/rust',
  '@shikijs/langs/scss',
  '@shikijs/langs/shellscript',
  '@shikijs/langs/sql',
  '@shikijs/langs/svelte',
  '@shikijs/langs/swift',
  '@shikijs/langs/toml',
  '@shikijs/langs/typescript',
  '@shikijs/langs/xml',
  '@shikijs/langs/yaml',
  '@wooorm/starry-night/source.c++',
  '@wooorm/starry-night/source.ruby',
  'shiki/core',
  'shiki/engine/javascript',
  // ─── 文档 / 图表 / 导出 ───
  'marked',
  'mermaid',
  'jspdf',
  'html2canvas',
  // ─── 工具 ───
  'tailwind-merge',
  'driver.js',
  // ─── 框架运行时（@h-ai/core / @h-ai/crypto / @h-ai/kit 在登录等路径引入） ───
  'nanoid',
  'process',
  'sm-cipher',
  // ─── bits-ui 的纯 JS 传递依赖（bits-ui 自身因含 .svelte 仍需 exclude） ───
  'bits-ui > @floating-ui/dom',
  'bits-ui > @floating-ui/core',
  'bits-ui > tabbable',
  'bits-ui > esm-env',
])

/**
 * 需要从 Vite 依赖预打包中排除的依赖清单。
 *
 * - bits-ui：自带 .svelte 源码，交给 vite-plugin-svelte 编译。
 * - @internationalized/date：bits-ui（被 exclude，按源码加载）内部用 `instanceof CalendarDate`
 *   判别日期类型。若应用侧用「已优化」副本、bits-ui 用「原始」副本，会产生两个模块实例导致
 *   instanceof 失败并抛 "Unknown date type"。统一排除，使两侧都加载同一份原始 ESM，单实例。
 *
 * @type {readonly string[]}
 */
export const haiOptimizeExclude = Object.freeze([
  'bits-ui',
  '@internationalized/date',
])

/**
 * 客户端按功能拆分依赖。Monaco 仅匹配编辑器核心，语言和本地化入口保留各自的按需导入。
 * maxSize 是 Rolldown 拆分模块时的输入字节预算，压缩由 Vite 在拆分后执行。
 *
 * @type {import('vite').BuildOptions}
 */
export const haiClientBuild = {
  rolldownOptions: {
    output: {
      codeSplitting: {
        groups: [
          // 按依赖顺序提取共享层，避免按文件大小拆开编辑器类与基类的初始化链。
          { name: 'monaco-core', test: /[\\/]monaco-editor[\\/]esm[\\/]vs[\\/]base[\\/]common[\\/]/ },
          { name: 'monaco-dom', test: /[\\/]monaco-editor[\\/]esm[\\/]vs[\\/]base[\\/]browser[\\/](?:dom|ui[\\/](?:button|inputbox|scrollbar)[\\/])/ },
          { name: 'monaco-browser', test: /[\\/]monaco-editor[\\/]esm[\\/]vs[\\/]base[\\/]browser[\\/]/ },
          { name: 'monaco-services', test: /[\\/]monaco-editor[\\/]esm[\\/]vs[\\/]platform[\\/](?:contextkey|theme|configuration|actions|instantiation|keybinding)[\\/]/ },
          { name: 'monaco-platform', test: /[\\/]monaco-editor[\\/]esm[\\/]vs[\\/]platform[\\/]/ },
          { name: 'monaco-text', test: /[\\/]monaco-editor[\\/]esm[\\/]vs[\\/]editor[\\/]common[\\/](?:core|config|languages)[\\/]/ },
          { name: 'monaco-model', test: /[\\/]monaco-editor[\\/]esm[\\/]vs[\\/]editor[\\/]common[\\/]model[\\/]/ },
          { name: 'monaco-editor', test: /[\\/]monaco-editor[\\/]esm[\\/]vs[\\/]editor[\\/]common[\\/]/ },
          { name: 'monaco-layout', test: /[\\/]monaco-editor[\\/]esm[\\/]vs[\\/]editor[\\/]browser[\\/](?:controller|viewParts)[\\/]/ },
          { name: 'monaco-view', test: /[\\/]monaco-editor[\\/]esm[\\/]vs[\\/]editor[\\/]browser[\\/]/ },
          {
            debugName: 'monaco-features',
            test: /[\\/]monaco-editor[\\/]esm[\\/]vs[\\/]editor[\\/]contrib[\\/]/,
            name: id => `monaco-${id.split(/[\\/]contrib[\\/]/)[1].split(/[\\/]/)[0]}`,
          },
          // Shiki 复合语法初始化时会展开依赖的语法，按语言保留原始的模块边界。
          {
            debugName: 'grammar',
            maxSize: 400_000,
            test: /[\\/]@shikijs[\\/]langs[\\/]/,
            name: id => `grammar-${id.split(/[\\/]/).pop()?.split('.')[0]}`,
          },
          { name: 'cipher', test: /[\\/]node_modules[\\/]sm-cipher[\\/]/ },
          { name: 'schemas', test: /[\\/]node_modules[\\/]zod[\\/]/ },
          { name: 'highlight', test: /[\\/]@shikijs[\\/](?:core|engine-javascript)[\\/]/ },
          { name: 'scheduling', test: /[\\/]node_modules[\\/]cron-parser[\\/]/ },
          { name: 'controls', test: /[\\/]node_modules[\\/]bits-ui[\\/]/ },
          { name: 'ui-locale', test: /[\\/](?:@h-ai|packages)[\\/]ui[\\/]dist[\\/]messages[\\/]/ },
          { name: 'ui-primitives', test: /[\\/](?:@h-ai|packages)[\\/]ui[\\/]dist[\\/]components[\\/]primitives[\\/]/ },
          { name: 'ui-compounds', test: /[\\/](?:@h-ai|packages)[\\/]ui[\\/]dist[\\/]components[\\/]compounds[\\/]/, maxSize: 600_000 },
          { name: 'ui-document', test: /[\\/](?:@h-ai|packages)[\\/]ui[\\/]dist[\\/]components[\\/]scenes[\\/]ai[\\/](?:AiDocumentEditor|Document\w+)\.svelte$/ },
        ],
      },
    },
  },
}
