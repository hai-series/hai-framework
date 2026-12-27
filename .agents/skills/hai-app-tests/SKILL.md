---
name: hai-app-tests
description: "编写或修复 hai 应用的 Vitest/Playwright 测试，按受影响用户流程选择、执行和复核质量门禁。"
---

# hai-app-tests

按[共享测试流程](../../../packages/cli/templates/skills/hai-app-tests/SKILL.md)选择测试层和验收证据。仓库内遵循 [测试规范](../../instructions/test-conventions.md) 的用例目录、夹具与命令；本仓库 CI 的结果身份、分组和复用条件见 [CI 文档](../../instructions/ci.md)。

审查 CLI 模板时，从实际 `create` 入口对照最小选项、默认工程和受影响的可选组合。对同一个模块分别检查选中、未选中时的依赖、配置、路由、脚本、三语资源和可达的技能链接。API 工程查服务响应，前端检查真实浏览器，原生端单列宿主证据。用打包后的 CLI 与依赖在仓库外安装，确认没有借用工作区路径或未声明的依赖。

改动 CLI 测试发现或参数转发时，在对应的 `test:scaffold-gates` 或 `test:deploy-gates` 命令后加 `--list`，先核对文件、名称和数量，再去掉 `--list` 实测。按[仓库部署验证](../../../docs/usage/governance/verification.md#repository-deployment-tests)区分脚手架、部署 SDK、CLI 部署和独立故障演练。清单比较只验证分组。启动流程可用 `pnpm test:startup --cwd apps/<应用目录名>` 定向验证。按[命令与用例检查](../../../packages/cli/templates/skills/hai-app-tests/validation.md#验证命令与测试是否生效)确认真正执行的范围。

修改 skill 示例、测试夹具或章节解析时，先运行 [LLMS.txt](../../../LLMS.txt) 中的对应正向检查。再用 `node scripts/verify-skill-regressions.mjs` 在临时副本中验证分页、环境隔离、API 目标、限流和章节检查。每个样本先要求原始用例通过，再只引入一处错误。仅同一文件的同一用例因预期断言失败才算拦截。超时、无关用例或其他诊断都要排查。单独报告反向验证结果，说明文字的业务含义仍需人工核对。
