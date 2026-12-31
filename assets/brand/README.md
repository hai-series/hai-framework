# Hai 品牌素材

<img src="hai.svg" width="160" height="80" alt="Hai" />

所有场景都使用完整的 Hai 字标。紫色圆体 H 与橙色 ai 相接，a 中的对话气泡代表一声「嗨」，i 旁的两道光线表示 AI 的回应。

| 使用场景       | Hai 字标                                    |
| -------------- | ------------------------------------------- |
| 随网页主题切换 | [SVG](hai.svg)                              |
| 浅色背景       | [SVG](light/hai.svg) · [PNG](light/hai.png) |
| 深色背景       | [SVG](dark/hai.svg) · [PNG](dark/hai.png)   |

透明 PNG 尺寸为 2320 × 1292。浏览器和应用图标将完整字标等比居中放在正方形画布上，提供 [SVG](favicon.svg)、[128 × 128 PNG](favicon.png)、[Windows ICO](icon.ico) 和 [macOS ICNS](icon.icns)。

## 更新素材

以本目录的 [hai.svg](hai.svg) 为源文件。三语根 README 直接引用字标。修改图形或配色后，同步浅色和深色版本、[方形画布版本](favicon.svg)、[三语架构图](../../docs/images/)、[官网静态文件](../../apps/framework-website/public/)、[示例应用](../../apps/)及 [CLI 模板](../../packages/cli/templates/)中的对应资源。

在仓库根目录运行以下命令导出桌面图标。核对结果后，按原文件名更新本目录、[桌面应用](../../apps/desktop-app/src-tauri/icons/)和桌面模板使用的尺寸。`128x128.png` 对应 `favicon.png`。

```sh
pnpm exec tauri icon assets/brand/favicon.svg --output tmp/hai-icons
```
