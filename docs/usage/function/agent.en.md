# Hai Agent API Reference

[简体中文](agent.md) · [English](agent.en.md) · [日本語](agent.ja.md)

[Quick start](#quick-start) · [API reference](#api-reference) · [Configuration](../configuration/agent.en.md) · [Data structures](../data/agent.en.md)

[Agent compatibility](../development/ai-acp.en.md#agent-compatibility)

Hai Agent is a SvelteKit workbench for signed-in users to create tasks, work with managed agents, review tool requests, and deliver artifacts.

<a id="module-dependencies"></a>

## Dependencies

| Dependency | Purpose | When required | Setup order |
| --- | --- | --- | --- |
| Repository-pinned Node.js, pnpm, and a browser | Install, build, and run the application | Always | Prepare the runtime and dependencies at the repository root. |
| `@h-ai/core`, `@h-ai/reldb`, `@h-ai/cache`, `@h-ai/crypto`, `@h-ai/storage`, `@h-ai/vecdb` | Configuration, durable data, cache, crypto, files, and vectors | Always | The app reads configuration, initializes these modules in order, and prepares its own tables. |
| `@h-ai/iam`, `@h-ai/kit`, `@h-ai/ui` | Login, route guards, and browser controls | Always | The app initializes IAM before verifying requests. Svelte consumes the built UI package. |
| `@h-ai/runner`, `@h-ai/ai`, `@h-ai/tools`, `@h-ai/tools-runner` | ACP, models, jobs, tools, and the Broker | Initialized by the app. Real tasks require a matching backend. | The app starts Runner, injects it and the host policy into AI, then creates the tool service and optional Broker. Startup stops on failure and shutdown is in reverse order. |
| Container engine, pinned image, model gateway, and Git when required | Run agents, container tools, and project publication | When the corresponding feature is enabled | Prepare the environment and model, then register authorized projects and tools. [Configuration](../configuration/agent.en.md#enable-agent) |

## Quick start

1. Install dependencies, build the application's workspace dependencies, and start development from the repository root.

   ```bash
   pnpm install --frozen-lockfile
   pnpm exec turbo run build --filter=agent^...
   pnpm --filter agent dev
   ```

2. Open the address shown in the terminal. For local signup, set `HAI_IAM_REGISTER_ENABLED=true` in `apps/agent/.env.local` and restart. Sign in, create a task, and find it in Task History.
3. Register a model and Runner environment before sending a real message. Select the agent in Task Settings, preview the execution plan, save, and send. Use the Results panel to inspect tools, sources, artifacts, and changes. [Register an agent](../configuration/agent.en.md#enable-agent)

## API Reference

`/api/workspace` and `/api/media` require the application's verified session. Writes require the same origin. Successful responses carry JSON, files, or audio. On failure, check the HTTP status and `{ code, traceId?, currentVersion? }`. Check `response.ok` first. For example, 401 requires sign-in and 409 can indicate a busy task or a version conflict. The server handles framework `HaiResult` values. The app uses SvelteKit `resolve` at a subdirectory mount.

### Login, task history, and task settings `/` and `/api/workspace`

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `GET /`, `POST /?/login`, `POST /?/logout` | Sign in, register, and sign out | Form fields `username` of 3–100 characters and `password` of 1–128. Use `operation=signup` when registration is enabled. | Redirects on success. If revocation is unconfirmed, the session remains available for a retry. | Use the homepage sign-in and sign-out actions. |
| `GET /api/workspace` | Read available configuration for the signed-in subject | No query parameters. | `HomeView` with preferences, agents, projects, tools, skills, and speech capabilities. | `fetch(workspaceUrl)` |
| `GET /api/workspace?pane=tasks&query=&archived=0&cursor=…` | Search, filter, and page through task history | `query` up to 400 characters, `archived` is `0` or `1`. Use the prior page's `nextCursor` as `cursor`. | `{items,nextCursor?}`, up to 100 per page. | Search for a title and select Load more. |
| `POST /api/workspace`, `new`, `rename`, `archive` | Create, rename, archive, or restore a task | Task UUID `id`. Rename takes `title` of 1–120 characters. Archive takes boolean `archived`. | Task record. An active turn can cause `busy`. | `{type:'archive',id:taskId,archived:true}` |
| `POST /api/workspace`, `plan`, `settings` | Preview or save task settings | `id` and `settings`. A save can include `carry`, default `false`. | Preview returns effective mode, reason, model, and environment. Saving updates the task and detaches its prior managed session. | `{type:'plan',id:taskId,settings}` |

##### Task settings

| Field | Values and purpose |
| --- | --- |
| `agentId`, `modelId`, `reasoningEffort` | Select a registered agent, plus an optional model and reasoning level. Omitted model and reasoning use backend defaults. |
| `mode` | `auto` by default, or `shared`, `user`, `task`. Shared is for verified read-only backends. User mode can reuse a worker for the same subject. A project or isolated task uses task mode. Preview to see the effective mode. |
| `profile`, `approval` | `read-only/workspace/full-access`, default `workspace`. Approval is `on-request` by default or `never`. Full access requires an administrator and task isolation. Shared execution is read-only. |
| `project`, `tools`, `rules` | Authorized project ID, up to 12 enabled tools, and up to 32 existing rule IDs. Arrays default to empty. |
| `output`, `runTimeoutMs` | `text` by default or `json`. Optional 1,000–600,000 milliseconds, with the framework's effective limit used when omitted. |

#### Scenario: Confirm the execution environment

Create a task for the registered release review assistant. Preview Task Settings and verify `release-agent` and `release-model`, then save. Enable Carry history summary before changing the backend if you want the next session to inherit a summary. Prior turns remain available in history. [Configuration example](../configuration/agent.en.md#enable-agent)

<a id="acp-workspace"></a>

### Conversation, ACP controls, and receipts `/api/workspace`

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `POST /api/workspace`, `send` | Submit a turn | Task and turn UUIDs. `text` has 1–24,000 characters. `knowledge/files/skills` accept up to 6/8/8 IDs, default empty. Omitted `memory` follows preferences. | `AgentTurn`. An accepted turn has a receipt. Reopen the same task if the response is lost. | `{type:'send',task:taskId,turn:crypto.randomUUID(),text:'Review the release notes'}` |
| `GET /api/workspace?task=…&after=0&offset=0&latest=1` | Resume and read events | Task UUID. `after` accepts 0–100,000, `offset` 0–10,000, both default to 0. Specifying `latest=1` reads only the last turn. | `{task,turns,events}` with up to 100 live events. | Use the last `sequence` as the next `after`. |
| `GET /api/workspace?task=…&stream=1` | Subscribe to workspace progress and reply text. | Task UUID and optional `checkpoint`. `Last-Event-ID` takes priority on reconnect. | `workspace` carries the latest turn and control events. `fragments` carries text deltas, with `reset` when replay is unavailable. The connection closes after the archived terminal state. | `new EventSource(workspaceUrl + '?task=' + taskId + '&stream=1')` |
| `POST /api/workspace`, `approval`, `revoke` | Answer a permission request or revoke a rule | Approval `id` is `approvalId`. Decisions are `allow-once/allow-session/always-allow/deny`. A revoke takes the rule ID. | Accepts the decision or returns an ownership, conflict, or expiration error. | `{type:'approval',id:approvalId,decision:'allow-once'}` |
| `POST /api/workspace`, `acp-elicitation` | Answer an elicitation | Request `id` and `response.action=accept/decline/cancel`. Accepting a form supplies matching `content`. Accepting a URL only sends the action. | `null` on success. The server checks ownership, deadline, and form constraints. | `{type:'acp-elicitation',id:requestId,response:{action:'decline'}}` |
| `POST /api/workspace`, `acp-config` | Change a native option between turns | Task ID, option `id`, and its advertised string or boolean `value`. The app allows reasoning level and speed on editable managed sessions. | Confirmed configuration. Fails while a turn runs or after the session binding changes. | `{type:'acp-config',task:taskId,id:'speed',value:true}`, using the advertised option ID. |
| `POST /api/workspace`, `cancel` | Stop the original turn | `id` is the turn UUID. | Returns the stop-request state. Read until a terminal state. Returns `busy` when a receipt is pending. | `{type:'cancel',id:turnId}` |

The browser uses GET for snapshots and SSE for task progress. Use POST to send, authorize, reply, or cancel. In a split deployment, frontend service A forwards SSE from Runner API service B. B reads control events and final turns from RelDB and temporary text from Redis Streams. Use the last `checkpoint` when reopening a subscription with retained state. On EventSource reconnect, `Last-Event-ID` takes precedence. A `fragments` event with `reset: true` tells the UI to wait for the final reply. [Deployment and sequence diagram](../../../apps/agent/deploy/README.en.md)

#### Scenario: Review release notes and stop the next turn

1. Send a request to check release notes and produce a patch. Expand the agent's thoughts and check its plan when present. When the tool asks for permission, choose Allow once.
2. For a structured request, fill in the title and format. HTTPS requests show the complete URL. Opening the new page consents to navigation. The agent can confirm completion separately.
3. In Results, open Tools and expand a row to inspect the status, diff, and host-provided terminal output. Updates merge into the same call. On narrow screens, use the header or conversation tool shortcut to open the drawer. Escape closes it and restores focus.
4. After the turn finishes, expand ACP session settings. Change advertised reasoning level or speed when editable. Use Task Settings to change the model. Choose a slash command to insert it into the editable composer, then send it or press `Ctrl/⌘ + Enter`.
5. Use Stop task once you have the receipt. Reload and open the original task to check the final Cancelled state. If a submission response is interrupted, keep tracking the original turn. [Receipts and retention](../data/agent.en.md#events)

```text
Browser submits a turn UUID
  → App reserves the turn and binds a managed session
  → Runner accepts and returns a receipt
  → Browser reads by sequence and answers prompts as needed
  → App saves the final result and event summary
```

The test signs in and creates tasks in the real SvelteKit app, then replays ACP events from a fixture. Run `pnpm --filter agent test:e2e e2e/acp-interactions.spec.ts` for desktop, dark, and narrow-screen screenshots. Verify real model and terminal support against the deployment. [Browser test](../../../apps/agent/e2e/acp-interactions.spec.ts) · [Agent compatibility](../development/ai-acp.en.md#agent-compatibility)

<a id="assets-and-tools"></a>

### Files, knowledge, artifacts, and tools `/api/workspace`

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `GET /api/workspace?pane=…` | Read resources or rules | `pane=knowledge/documents/memory/files/artifacts/permissions`. Files, artifacts, knowledge bases and documents accept `cursor`. Memory accepts `query`. | Paged resources, knowledge documents, memories, or rules. | `GET /api/workspace?pane=artifacts` |
| `POST /api/workspace`, multipart `file` | Upload a private attachment | Nonempty file up to 8 MiB, with a name up to 128 characters. | Resource ID and metadata. Invalid files return `file-type`. | Choose a file in the composer. |
| `POST /api/workspace`, `knowledge-add/index/remove/delete` | Create, index, remove documents, or delete a knowledge base | Base UUID `id`. Create takes `title` of 1–120 characters. Index takes document UUID `document`, `title` of 1–160 characters, and `text` up to 400,000 characters or attached `file`. Remove takes `document`. | Knowledge operation result after checking ownership of the base and any file. | `{type:'knowledge-remove',id:baseId,document:docId}` |
| `GET /api/workspace?download=…`, `?preview=…` and `POST` `publish` | Download, preview, and confirm a project patch | Resource UUID. Publication requires project permission and a registered remote. | File, `title/patch/files/project/partial`, or task branch information. | Open `workspace.patch` in Artifacts, review the diff, and publish. |
| `POST /api/workspace`, `artifact-create/save/rewrite` | Create an artifact, save a version, or prepare a rewrite | Create takes `title` (1–160 characters), `kind=markdown/html/table/chart`, and an optional resource UUID `id`. All three take `content`, with up to 1 MiB of editable content. Save and rewrite take a resource `id` and integer `baseVersion` (1–999,999). Rewrite also takes `selectedText` (1–64,000 characters) and `instruction` (1–4,000 characters). | A document, `{status:'saved',document}`, or `{content}` to review. A conflict leaves the draft available. | `{type:'artifact-save',id:artifactId,baseVersion:1,content:'# Release'}` |
| `GET/HEAD /api/workspace?artifact=…`, `?artifactHistory=…`, `?media=…` | Read a document, history, or media | Resource UUID. `artifact/media` accept `version`, default current. `media` accepts `attachment=1` and range requests. | Authorized document, history, or file stream. | `GET /api/workspace?artifact=<UUID>&version=2` |
| `GET /api/workspace?catalog=1`, `?toolRun=…`, `?toolKey=…` and `POST` `tool-run/tool-cancel` | Browse, run, and stop manual tools | Submit the catalog `name` (up to 64 characters), argument object `input`, caller-generated `idempotencyKey` (1–128 characters), and optional task UUID `task`. Inspect with `toolRun` or cancel using a receipt ID (up to 2048 characters). Use the original key as `toolKey` to recover a lost receipt. | Catalog, job status, artifact reference, or error. | Choose a tool in the Tools workbench, enter arguments, and open its output. |

Use `pane=knowledge` for up to 100 bases. Request `pane=documents&query=<base UUID>` for up to 40 documents in the selected base. Pass each list’s `nextCursor` as its own `cursor`. The `knowledgeState` field is `initializing`, `ready` or `failed`. Existing bases without a state remain readable. Retry `knowledge-add` with the same ID after setup failure. Document reads can be retried independently.

#### Scenario: Review and save an artifact

Create Markdown in Artifacts and save a version. Open an earlier version as a draft and save after reviewing it. If another tab has saved a newer version, preserve your edits, load the latest version, and merge. When the project patch preview is truncated, download the full patch. Review the diff and destination before confirming publication to a task branch. [Artifact data](../data/agent.en.md#files) · [Tool settings](../configuration/agent.en.md#enable-workbench)

<a id="personal-and-audio"></a>

### Preferences, memory, and audio `/api/workspace` and `/api/media`

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `POST /api/workspace`, `personal` | Update defaults and memory policy | `agentId/voice/preference` default to empty, `mode` to `auto`, `memoryRead` to `false`, and `memoryWrite=none/confirm/on-success` to `confirm`. | Updates preferences. New tasks use the agent and memory defaults. | Save in Personal. |
| `POST /api/workspace`, `memory-add/edit/remove/confirm` | Maintain the signed-in user's memories | Add or edit uses `text` of 1–4,000 characters. Edit and remove identify an entry. Confirm uses the proposal `id` and boolean `save`. | Saves, removes, or resolves the record. | `{type:'memory-confirm',id:proposalId,save:true}` |
| `POST /api/media` | Transcribe a file or read a response aloud | Multipart `audio` is WAV/MP3 up to 8 MiB. JSON `text` is 1–5,000 characters, with optional `voice` up to 100. | Transcription returns `{text}`, synthesis returns WAV. Invalid input or an unavailable model fails. | Use the microphone or the playback action on a reply. |

#### Scenario: Confirm a proposed memory

Set Ask before saving in Personal and enable memory for one turn. After the turn finishes, inspect the proposal in Memory and save or discard it. With ASR enabled, the transcript goes into the composer for editing before sending. With TTS enabled, finished replies can be played and stopped by the user. [Models and scenarios](../configuration/ai.en.md)
