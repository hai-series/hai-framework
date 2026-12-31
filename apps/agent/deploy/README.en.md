# Agent workspace and two Docker workers

[简体中文](README.md) · [日本語](README.ja.md) · [Deployment and sequence diagrams](README.md#deployment)

The Compose project runs the existing Agent workspace as A (Web), B (Runner API), C (Worker), and D (Worker). Each worker can run one Codex test task at a time.

| Connection                          | Protocol and responsibility                                                                                                                                                                                                                                                  |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Browser ↔ A ↔ B                     | Same-origin HTTP for snapshots and actions. A forwards workspace calls to B over private HTTP with a service token and the IAM session. B emits SSE with progress, and A streams it to the browser. The browser resumes by receipt and event sequence using `Last-Event-ID`. |
| B and C/D ↔ RelDB                   | B submits and reads the workspace and Runner state. Each worker claims its job, renews its lease, and appends events and results using SQL. B reads durable control events by cursor.                                                                                        |
| C or D ↔ Codex task                 | The worker creates a per-turn Rootless Podman task container and uses ACP over stdio for sessions, prompts, tools, permissions, and cancellation. The UI displays controls supported by the events it receives.                                                              |
| Codex → test dependencies and model | `docker compose` uses the Docker-compatible API on `/tmp/hai-podman.sock` to run containers on the task's own Rootless Podman engine. Codex connects to the fixed Responses relay in its worker's private `hai-acp` network.                                                 |

Redis backs streamed text, sessions, and rate limits, Qdrant stores vectors, and RustFS provides S3 storage. The workspace backends are shared. The test PostgreSQL and Redis instances have a separate lifetime per task. With configured tool environments, the Tools workbench calls B through A, and a worker runs the resulting managed jobs.

Keep the ingress, APIs and privileged workers in separate failure domains. See [multi-host deployment and failover](../../../examples/deployment/ha/README.md).

## Start

Use a Linux Docker host with cgroup v2, user namespaces, loop devices, and ext4. Run C/D on trusted execution nodes. Their outer Docker containers use `privileged` to delegate cgroups and mount task disks. Each worker has its own subuid/subgid range, image store, and 6 GiB ext4 task slot.

From the repository root, build the fixed Codex image and export it for both workers.

```bash
pnpm --filter @h-ai/ai agent:build codex-acp --engine=podman --variant=podman
mkdir -p tmp
podman save --format docker-archive -o "$PWD/tmp/codex-compose.tar" 'sha256:<image digest from the build>'
cp apps/agent/deploy/compose.env.example .env.agent-compose
chmod 600 .env.agent-compose
```

Set `HAI_CODEX_IMAGE` to the full `imageId`, and `HAI_CODEX_ARCHIVE` to the archive's absolute path. Set the model name, the Responses base URL (for example, ending in `/v1`), and the upstream credential in `HAI_CODEX_MODEL`, `HAI_CODEX_UPSTREAM_URL`, and `HAI_CODEX_UPSTREAM_KEY`. Each worker's relay uses the upstream credential. Generate separate random values of at least 32 characters for `HAI_RUNNER_API_TOKEN` and `HAI_CODEX_RELAY_TOKEN`. Fill in the administrator password and the datastore credentials. B creates `admin` when the user table is empty.

```bash
docker compose --env-file .env.agent-compose -f apps/agent/deploy/compose.yaml up -d --build --wait
docker compose --env-file .env.agent-compose -f apps/agent/deploy/compose.yaml ps
```

PostgreSQL is the default. For MySQL, fill in `HAI_AGENT_MYSQL_ROOT_PASSWORD` and start an isolated project.

```bash
docker compose -p hai-agent-mysql --env-file .env.agent-compose \
  -f apps/agent/deploy/compose.yaml -f apps/agent/deploy/compose.mysql.yaml up -d --build --wait
```

Open `HAI_AGENT_ORIGIN`, which defaults to `http://127.0.0.1:3100`, sign in, and send a task. In production, use an HTTPS reverse proxy, set the browser-facing origin, and disable response buffering for SSE. Prepare test images and dependencies before submitting tasks. The task network reaches the private model relay. To investigate startup, use `logs web runner-api worker-c worker-d` with the same Compose project. `down` stops the services and retains persistent volumes.

B initializes the Redis cache revision for a fresh IAM database. Use offline recovery if the revision is missing for an existing IAM database. Each worker resolves the model upstream's IPv4 address at startup. Restart C/D after the upstream address changes. [IAM cache recovery](../../../docs/usage/data/iam.en.md#iam-read-cache-recovery)

Concurrent image imports and test runs can contend for disk I/O on a shared host. Compose sets a 30-second timeout for regular Redis commands and a 60-second Runner lease. The text replay client uses a separate 400 ms command timeout. Check cache errors in A/B and lease logs in C/D, then [verify the final receipt and inspect database lock waits](../../../docs/usage/data/agent.en.md#events).

RelDB stores the workspace, queue, leases, controls, and final history. C/D publish text to Redis Streams. A forwards SSE and `Last-Event-ID`. B reads both cursors and independently archives completed turns. If fragments expire, the page clears the preview and displays the archived reply when it arrives.

Streams retain up to 1,024 entries and 512 KiB of text per execution generation for one hour from the last write. This removes one SQL event write per 50 ms text batch. Check Redis `MEMORY USAGE`, AOF I/O, and the RelDB archival backlog. Bring the Runner API back within the Runner result retention window after a prolonged outage.

## Two-worker acceptance

```bash
pnpm --filter agent exec playwright install chromium
pnpm --filter agent test:compose
HAI_AGENT_TEST_DB=mysql pnpm --filter agent test:compose
```

Both runs exercise a real browser and two Codex CLI processes through ACP. Each process scaffolds with `hai create` and tests PostgreSQL and Redis using its task-local Docker Compose. The browser reconnects by cursor, observes expiry, closes one page before completion, and restores the final reply from RelDB. Evidence and screenshots are stored under `tmp/agent-compose-e2e.*`.
