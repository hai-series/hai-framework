# Deploy and recover an application

[Deploy and operate](README.en.md) · [Build and deployment settings (Chinese)](../configuration/delivery.md)

Decide which services to update, which environment receives the change, and how you will verify the application. Use this page for the deployment sequence and the settings manual for detailed inputs and defaults.

<a id="inspect-release-plan"></a>

## Inspect the target and release plan

From the app root, with `hai.json` configured, run these read-only commands.

```sh
pnpm run deploy --env test --plan
pnpm run deploy --env test --plan --inspect-remote
```

The first command checks the local artifacts, target environment, and services to update or retain. `root` is the project root and `serviceDir` contains the service source and configuration. The second command also uses SSH to inspect the last successful remote release. `verified` confirms that release, `not-inspected` means the target was left unchecked, `missing` means no baseline was found, and `unavailable` means the check could not establish one.

Prepare the target, credentials, ports, HTTPS, and dependencies for the planned environment. [Environment and secrets (Chinese)](../configuration/delivery.md#环境和秘密的来源) · [Server prerequisites (Chinese)](../configuration/delivery.md#离线交付与服务器条件)

## Build the right artifact

Use `compile` for source compilation, `image` for a service image, and `app` or `desktop` for native packages. `serv` and `web` can be Compose services. Check the root `name` and `version` and the paths under `hai.json.build`.

```sh
pnpm build --target image
# Replace this sample path with the artifact directory printed by the build.
ARTIFACT_DIR='.hai/build/docker/example-build-id'
pnpm run deploy --env test --artifact-dir "$ARTIFACT_DIR"
```

The second command changes the target. Run it against an isolated test environment first and verify the application there.

## Prepare SSH and HTTPS

Check the SSH identity, host fingerprint, remote directory, and exposed ports. Keep SSH private keys on the operator machine. Supply passwords through its private environment or a hidden prompt. The target configuration stores the variable name. Uploads use a dedicated staging directory and verify the archive with SHA-256. Operator scripts need `mktemp` and `sha256sum` or `shasum` on POSIX, or `Get-FileHash` in PowerShell. The Linux target needs GNU `realpath` and `mv`. Old bundles use the scripts they shipped with.

Put private middleware values in `.env.<environment>.local` or a secret manager and public overrides in `.env.<environment>`. Check deployment precedence before debugging. Set `HAI_CORE_LOGGING_LEVEL=debug` in the chosen environment for deployment diagnostics. [SSH and middleware (Chinese)](../configuration/delivery.md#ssh端口中间件与云服务) · [Environment precedence (Chinese)](../configuration/delivery.md#环境和秘密的来源)

For HTTPS, supply a PEM certificate and private key or let Certbot obtain and renew them. Use a full release for first-time HTTPS or a changed certificate layout. `--yes` reuses saved settings. Issuance requires accepting the terms, a public domain, port 80, and access to the CA. Supply your own certificate for isolated environments. [HTTPS settings (Chinese)](../configuration/delivery.md#可选https证书)

<a id="deliver-and-verify"></a>

## Deliver a full bundle or update individual services

![Build, preflight, health checks, and runtime configuration](../images/deployment-lifecycle.svg)

```sh
pnpm run deploy --env test --build --bundle-only
pnpm run deploy --env test --build --services web
```

The first command creates a full `.tar.gz` bundle locally. Copy the complete delivery directory and use `deploy.ps1` on Windows, `deploy.sh` on Linux or macOS, or `sh deploy-local.sh` on the isolated Linux target. If you only copy the archive, extract it on Linux and follow `APPLY.txt` alongside `apply.sh`.

The second command updates `web` on the target using its successful full baseline. Use a full release for a first deployment or a topology change. Moving an existing backend to a different database or storage family requires a separate target and data migration. For private host mappings, configure each image's `extra_hosts` in `hai.json`, rebuild, and release that service. Check `manifest.partial`, `selectedServices`, version, build ID, checksums, port mappings, and the retained services. [Manual upload (Chinese)](../configuration/delivery.md#只复制归档时手工部署) · [Full and incremental releases (Chinese)](../configuration/delivery.md#全量和增量怎样选择)

After success, the target clears the incoming archive and extracted staging directory. It keeps release configuration and results; the runtime retains images. Check health and readiness, public version, sign-in, a list refresh, and persisted records. The target advances `current` after local health checks. Services with HTTP health endpoints explicitly disabled still need a running container. If verification from the operator machine fails, the remote release may already have succeeded. Inspect the result, firewall, DNS, and network before retrying.

![Public sign-in page of a generated Fullstack app](../images/deployment-login-desktop.png)

<a id="manage-containers"></a>

## Manage containers on the server

After a successful Docker or Podman deployment, `apply.sh` installs five scripts in the deployment root. Run them as the original deployment account. Each reads the complete Compose snapshot from `current` and verifies the identity of the container store.

| Command | What it does |
| --- | --- |
| `./start.sh [services…]` | Start services or recreate missing containers from local images. Existing containers and volumes are retained. A missing active volume for a bundled service stops startup. |
| `./stop.sh [services…]` | Stop containers and retain them and their volumes. |
| `./restart.sh [services…]` | Restart existing containers. |
| `./status.sh [services…]` | List running, stopped, or missing containers. |
| `./logs.sh [--tail N] [-f] [services…]` | Show the last 100 lines per container by default. Use `--tail` to change the count and `-f` or `--follow` to follow logs. |

Without service names the scripts use the complete current release. Start, stop, and restart share `.deploy.lock` with the release. Wait for the active operation to finish if the lock is held. Status and logs are available during a release. If preflight finds custom scripts with one of these names, move the custom files before retrying the release.

```sh
cd /opt/hai/apps/my-app-prod
./status.sh
./logs.sh --tail 50 -f serv
```

Replace the directory and `serv` with the actual deployment root and service. Press `Ctrl+C` to stop following logs.

<a id="restart-with-config"></a>

## Restart after changing runtime configuration

Serv and SvelteKit SSR read `<deployment-root>/config/.env.runtime` at startup via a read-only mount at `/run/hai/config`. Back up the file, change a value such as `HAI_STORAGE_PUBLICENDPOINT`, and run `./restart.sh serv` or `./restart.sh web` for SvelteKit SSR. Then verify health and the affected user flow. Restore the backup and restart if verification fails. Keep the source environment in sync with lasting configuration changes.

Node backends read the file again after an editor replaces it atomically. Static web assets, native middleware settings, ports, mounts, and gateway routing and limits need a release. Web-only or middleware-only updates retain the current app configuration. A backend-only update keeps server-managed connections and takes other values from the new bundle. A full release uses the new bundle and resolves retained managed credentials. Release directories keep configuration snapshots. [Runtime configuration (Chinese)](../configuration/runtime.md#部署后重启加载运行配置)

The bundle's `README.txt` and archive's `APPLY.txt` list files, precedence, and variable names. The bundled `.env.runtime` is the release input, the file under the deployment root drives the running app, and `releases/<ID>/` contains historical snapshots. After rotating an external PostgreSQL password, update the source environment and release the backend. Resolve conflicts between connection URL and individual passwords. Use a full release to switch between external and bundled middleware.

<a id="recover-a-release"></a>

## Recover with the correct credentials and volumes

Back up `managed-secrets.env`, `persistent-backends`, and data volumes together. An existing volume must match the service, volume name, and backend family in the ledger. If a record or active volume is missing or conflicts, restore verified backup material before retrying.

Choose `remote.runtime` explicitly for production. For rootless Docker set `remote.dockerMode: rootless` and use the deployment account's Docker user service. If `auto` selects a new engine after an installation, restore the previous runtime, account, and storage before retrying. Migrating engines requires a data migration and verification. [Remote engine identity (Chinese)](../configuration/delivery.md#目标服务器的引擎身份)

For a failure, inspect `result-<deploymentId>.json`, `current`, the actual containers, and `remoteRecovery`. `passed` confirms the old ports and paths are healthy. `failed` requires investigation. `unknown` calls for a new read-only connection. Keep the fixed lock file in place. A kill or a power failure can prevent recovery handlers from running, even after the lock is released.

To roll back a successful release, use the **current CLI**, the old artifact and matching configuration, and make a **new full deployment ID**. Leave out `--build` and `--services`. Keep the `current` pointer under deployment control. Check the middleware major versions and database schema before releasing. Restore a compatible backup if needed and handle external effects such as payments and messages separately. Compose replaces selected containers and can cause a short interruption. Schedule a maintenance window and rehearse recovery. [Recovery and rollback instructions (Chinese)](../configuration/delivery.md#失败恢复与发布后回滚)
