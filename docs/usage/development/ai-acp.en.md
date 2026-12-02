# Run ACP agents in an application

<!-- translation: partial -->

[Feature guides](README.en.md) · [First tool walkthrough](../getting-started/acp-tools.en.md) · [AI API](../function/ai.en.md)

Use this page to choose a host, connect the worker, and follow a turn. For the full configuration, TypeScript examples, and Git flows, use the [complete Chinese guide](ai-acp.md).

## Choose where the agent runs

| Host | Use it when | Prepare |
| --- | --- | --- |
| `embedded` | Your app starts and owns a local agent process | Install the agent executable and register its model in `llm.models` |
| `builtin-service` | The execution node manages a Podman or Docker container | Register a pinned image in Runner and configure the model and storage |
| `custom-service` | Your app connects to a native ACP service already running on HTTP or WebSocket | Use the agent's verified transport and server-side credentials. The remote service owns its model configuration |

For a managed job, pick a `user` worker for a single identity or a `task` worker when execution needs isolation. A `shared` worker needs an adapter validated for read-only, multi-session execution. `auto` selects from the allowed modes. Inspect the plan to see which mode was chosen before sending a turn. [Agent compatibility matrix (Chinese)](acp-agent-compatibility.md) · [Runner configuration](../configuration/runner.en.md)

## Connect the worker and the application

1. Prepare the shared state for all nodes. Initialize RelDB, the required AI storage, and Runner before AI. Pass the initialized Runner to `ai.init(config, { runner })` and check the result.
2. Register the agent and any project repositories. Give each Git repository its default branch. If the application offers a per-session worktree, choose it when creating the session and use the workspace only within its authorized scope.
3. Get the user and tenant from the authenticated server context. Resolve the permitted agent, workspace, and tools on the server. Preview a task using the trusted scope, then submit the turn. Store the accepted receipt so the app can look up status and resume events after disconnecting.
4. Observe the terminal state and resource cleanup. Use the receipt to check an unknown outcome before retrying. Previewing project files and publishing a branch are separate application operations that require authorization.

<a id="managed-acp-interactions"></a>

## Handle events and interactions

Keep the receipt with the application task and resume from the last consumed cursor. Apply tool, plan, text, approval, and terminal events as they arrive. Agent-specific controls appear only for supported capabilities. Render a waiting approval with its available responses and retain the context needed to submit the decision. Terminal logs and tool forms require host support. [Agent workbench configuration](../configuration/agent.en.md)

<a id="managed-tool-display"></a>

Tool results can display progress and link to artifacts. Applications authorize artifact reads by their actual owner and scope. A cancellation request is accepted before the final task state or external effect is known. [Tool receipts and events](../function/tools-runner.en.md)

<a id="nested-rootless-podman"></a>

## Use nested rootless Podman for authorized tests

This option applies to a managed, explicitly selected `task` with an environment that supports the `nested-rootless-podman` preset. The execution node must meet the deployment checks, including rootless support at both layers and the job's own disk allowance. Give permission for the specific task and environment. Use the complete guide for node preparation, the request, and the checks before production use. [Nested Podman procedure (Chinese)](ai-acp.md#nested-rootless-podman)
