---
name: hai-app-tests
description: "编写或修复 hai 应用的 Vitest/Playwright 测试，按受影响用户流程选择、执行和复核质量门禁。"
---

# hai-app-tests

按[共享测试流程](../../../packages/cli/templates/skills/hai-app-tests/SKILL.md)选择测试层和验收证据。仓库内遵循 [测试规范](../../instructions/test-conventions.md) 的用例目录、夹具与命令；本仓库 CI 的结果身份、分组和复用条件见 [CI 文档](../../instructions/ci.md)。

改动 CLI 测试发现或参数转发时，先用 `pnpm --filter @h-ai/cli test:scaffold-gates --list` 核对目标用例，再用对应过滤条件运行实际测试。启动流程可用 `pnpm test:startup --cwd apps/<应用目录名>` 定向验证。按[命令与用例检查](../../../packages/cli/templates/skills/hai-app-tests/validation.md#验证命令与测试是否生效)确认真正执行的范围。

修改 skill 示例、测试夹具或章节解析时，先运行 [LLMS.txt](../../../LLMS.txt) 中的对应正向检查。再用 `node scripts/verify-skill-regressions.mjs` 在临时副本中验证分页、环境隔离、API 目标、限流和章节检查。每个样本先要求原始用例通过，再只引入一处错误。仅同一文件的同一用例因预期断言失败才算拦截。超时、无关用例或其他诊断都要排查。单独报告反向验证结果，说明文字的业务含义仍需人工核对。
