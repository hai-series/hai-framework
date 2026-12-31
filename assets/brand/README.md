# Hai 品牌素材

<img src="hai.svg" width="160" height="80" alt="Hai" />　<img src="favicon.svg" width="64" height="64" alt="H" />

紫色圆体 H 与橙色 ai 相接。a 中的对话气泡代表一声「嗨」，i 旁的两道光线表示 AI 的回应。小尺寸图标保留 H 和两道光线。

| 使用场景       | Hai 字标                                    | H 图标                                        |
| -------------- | ------------------------------------------- | --------------------------------------------- |
| 随网页主题切换 | [SVG](hai.svg)                              | [SVG](favicon.svg)                            |
| 浅色背景       | [SVG](light/hai.svg) · [PNG](light/hai.png) | [SVG](light/icon.svg) · [PNG](light/icon.png) |
| 深色背景       | [SVG](dark/hai.svg) · [PNG](dark/hai.png)   | [SVG](dark/icon.svg) · [PNG](dark/icon.png)   |

透明 PNG 的字标尺寸为 2320 × 1292，图标为 1320 × 1320。另有 [128 × 128 PNG](favicon.png)、[Windows ICO](icon.ico) 和 [macOS ICNS](icon.icns)。

## 更新素材

以本目录的 [hai.svg](hai.svg) 和 [favicon.svg](favicon.svg) 为源文件。三语根 README 直接引用字标。修改图形或配色后，同步浅色和深色版本、[三语架构图](../../docs/images/)、[官网静态文件](../../apps/framework-website/public/)、[示例应用](../../apps/)及 [CLI 模板](../../packages/cli/templates/)中的对应资源。

在仓库根目录运行以下命令导出桌面图标。核对结果后，按原文件名更新本目录、[桌面应用](../../apps/desktop-app/src-tauri/icons/)和桌面模板使用的尺寸。`128x128.png` 对应 `favicon.png`。

```sh
pnpm exec tauri icon assets/brand/favicon.svg --output tmp/hai-icons
```
