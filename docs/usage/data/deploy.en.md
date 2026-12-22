# @h-ai/deploy Data Structures

[简体中文](deploy.md) · [English](deploy.en.md) · [日本語](deploy.ja.md) · [README](../../../packages/deploy/README.en.md)

[Quick start](../function/deploy.en.md#quick-start) · [API reference](../function/deploy.en.md#api-reference) · [Configuration](../configuration/deploy.en.md)

The build machine uses a `buildId` to identify one batch of exported images. The packaging machine generates a `deploymentId` for the selected environment. The target uses it to name the step log, result and release directory. One `buildId` can produce several deployment bundles. Operators use the build ID to check the delivery input and the deployment ID to check execution and recovery on the target.

<a id="files"></a>
<a id="files-and-artifacts"></a>

## Files and runtime records

Deploy owns zero SQL tables and zero cache keys. Middleware owns application data in its volumes or external services. Vercel and cloud provisioners store resources on their respective platforms. Deploy returns resource identifiers for callers to look up.

| Location | Writer and purpose | Reading and retention |
| --- | --- | --- |
| Project environment directory | Project maintainers and the deployment wizard save target connections and application variables | The CLI and SDK read by mode. Maintainers manage shared and private files |
| `~/.hai/credentials.yml` | `deploy.credentials` saves local deployment credentials | The CLI or a process that calls `deploy.credentials.load()` reads it. The local user manages it. Entries have no automatic expiry |
| `.hai/build/docker/build-<project>-image-<buildId>/` | The CLI publishes image tar files and `manifest.json` on build | Deploy reads a selected batch. The one line in `.hai/build/docker/latest` is the most recently published batch directory name, such as `build-orders-image-20261130-093015-a1b2c3-1.2.3` |
| `.hai/cache/images/` | The packaging machine caches middleware image tar files and checksums by engine, image content identity and reference | Checksums are verified before reuse. Clear this directory when no packaging process is using it. Missing archives are exported as needed |
| Private delivery directory | The packaging machine creates a `.tar.gz` or `.tar`, transfer scripts and instructions | The operator or target reads it. Keep it through delivery and verification and handle it as private |
| `<root>/` | The target script saves execution records, runtime settings and persistent bindings | `<root>` is `<remote.baseDir>/<projectName>`, for example `/opt/hai/apps/orders-test`. Operators use it for inspection, backup and cleanup |

<a id="environment-records"></a>

### Environment files and local credentials

| Record | Format and example | Read and write rules |
| --- | --- | --- |
| `.env.<mode>` | dotenv. For example, `HAI_DB_HOST=db.intranet.example` in `.env.test` | Shared settings for an explicit deployment mode. It can be empty. `targetValues` contains only entries declared here |
| `.env.<mode>.local` | Private dotenv. For example, `HAI_DEPLOY_PROVIDER_SSH_HOST=staging.example.com` in `.env.test.local` | Stores private overrides and credentials for that mode. A write to the private layer ensures the Git ignore rules apply |
| `~/.hai/credentials.yml` | YAML mapping with scalar values. For example, `HAI_DEPLOY_PROVIDER_SSH_USERNAME: deploy` | `deploy.credentials.saveAll()` accepts string values and `HAI_DEPLOY_*` names. Loading only fills keys missing from the process |
| `DeploymentEnvironment` | `environment` (normalized mode), `envDir` (absolute directory), `values` (merged variables), `targetValues` (entries in the shared mode file) | Returned by `deploy.loadDeploymentEnvironment()`. May include secrets. `values` sets the selected `HAI_DEPLOY_ENVIRONMENT` and derives the Core environment from the mode when no Core environment is set |

Saving stages replacement files and rollback copies. If a later write fails, Deploy restores replaced files and permissions in reverse order and removes files created by the attempt. If concurrent changes or a restoration error prevent a full restore, the error returns `ext.rollbackIncomplete: true`. Deploy retains private recovery copies and the ignore rules protecting them as needed. Resolve the directory state and load a fresh environment before proceeding. [Environment loading and saving](../function/deploy.en.md#environments)

<a id="example-data"></a>
<a id="artifact-manifest"></a>
<a id="verify-the-deployment-artifact"></a>

### Build manifest and receipt

`DeploymentArtifact` is the `manifest.json` in an image batch directory. The application version comes from `package.json.version` at the project root. The CLI generates a build ID from the build timestamp, a random suffix and the application version.

| Field | Type, default and example | Purpose |
| --- | --- | --- |
| `version` | Fixed value `5` | Manifest format |
| `primaryService` | `serv` or `web`, required | Primary application role. Use `web` for a standalone site and `serv` when the topology includes a backend and a site |
| `appVersion`, `buildId` | Semantic version (up to 80 characters) and batch ID (up to 128 characters), both required | Identify the application version and this build |
| `source.commit`, `source.dirty` | Optional `source` object with commit SHA or `unknown` and a Boolean or `null` | Git state observed at build start. `null` means the build could not determine whether the worktree was clean |
| `partial`, `hasWeb` | Booleans, both default `false` | Whether the batch contains a subset of roles and whether the complete project has Web. A partial batch still records the full topology |
| `webBasePath` | Required string, such as `/orders`, or an empty string for the site root | Prefix used by the Web build. A non-empty prefix requires a Web role. Trailing slashes are prohibited |
| `servContainerPort`, `webContainerPort` | Optional integers, 1–65535 | Explicit listener ports for the full topology, also recorded in partial builds |
| `images[].name`, `images[].file` | `serv` or `web`, and `<role>-<appVersion>.tar` | At least one image, at most one per role. A complete batch includes every role in the full topology |
| `images[].imageRef`, `images[].sha256` | Version-tagged image reference and 64 lowercase hexadecimal digits | Reference in the archive and the SHA-256 of the tar contents. The `latest` tag is prohibited |
| `images[].platform`, `images[].containerPort` | Optional `os/architecture`, such as `linux/amd64`, and optional port integer 1–65535 | Engine-reported platform and the image's container port |

This is an `orders` batch with a single backend image. The checksum illustrates the format. During delivery, Deploy recalculates the SHA-256 of the adjacent `serv-1.2.3.tar`.

```json schema=@h-ai/deploy:DeploymentArtifactSchema
{
  "version": 5,
  "primaryService": "serv",
  "appVersion": "1.2.3",
  "buildId": "20261130-093015-a1b2c3-1.2.3",
  "partial": false,
  "hasWeb": false,
  "webBasePath": "",
  "images": [
    {
      "name": "serv",
      "file": "serv-1.2.3.tar",
      "imageRef": "localhost/hai-orders-serv:20261130-093015-a1b2c3-1.2.3",
      "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      "platform": "linux/amd64",
      "containerPort": 3000
    }
  ]
}
```

On success, `hai build --target image --json` writes one line containing a `BuildReceipt`. `schemaVersion: 1` is the receipt format version. `artifactDir` is the absolute batch path, `manifestPath` is the absolute path to its `manifest.json` and `manifest` is the full object above. Automation callers save the receipt and verify paths, manifest and image contents against their expected project root, roles and platform. [Receipt verification API](../function/deploy.en.md#programmatic-release-verification)

<a id="deployment-bundle"></a>

### Private deployment bundle

The offline delivery directory contains the archive, `deploy.sh`, `deploy.ps1`, `deploy-local.sh`, `deploy-target.json`, `read-target.awk` and `README.txt`. `deploy-target.json` holds transfer settings such as host, user and target directory. Password authentication records the environment variable name, for example `HAI_DEPLOY_PROVIDER_SSH_PASSWORD`. `APPLY.txt` inside the archive also explains how to apply it manually on the target.

| Archive path or field | Contents and purpose |
| --- | --- |
| `bundleFormat` and `deploymentId` in `manifest.json` | Format is fixed at `2`. The release ID uses `YYYYMMDD-HHmmss-<6 hex digits>`, for example `20261130-094510-d4e5f6` |
| `deploymentTarget` in `manifest.json` | `projectName`, `directory`, `runtime`, `dockerMode`, `hostAddress`, `hostPort` and `publicUrl`, plus `host`, `port` and `username` when SSH is configured |
| `selectedServices`, `partial`, `images` and `metadata` in `manifest.json` | Selected roles or services, release scope, packaged application images and execution metadata such as layout, health routes, dependencies, proxy and bindings |
| `apply.sh`, `.hai/SHA256SUMS` | Target-side script and SHA-256 checksums of bundled files such as `images/serv-1.2.3.tar`. The staged execution API also checks the caller's saved digest for the entire archive |
| `config/.env.runtime`, `.hai/middleware-runtime.env` | Release input for the application environment and middleware-native environment values. Both may contain private values |
| `.hai/compose.json` and other files in `.hai/` | Compose definitions for selected services and generated assets where needed, such as proxy, TLS, request policy, candidate credentials and runtime loader |
| `images/` | Archives of the selected application, gateway and dependency images for the target engine to import |

<a id="remote-records"></a>
<a id="inspect-deployment-progress"></a>

### Releases and progress on the target

| Path under `<root>` | Contents and timing | Retention and lookup |
| --- | --- | --- |
| `incoming/` | Uploaded archive and extracted contents. Each transfer uses a separate subdirectory | Removed for the transfer after success. A failed or uncertain transfer can be inspected for diagnosis |
| `.deploy.lock` | File lock held during deployment, recovery and management commands that start, stop or restart containers | Preserve the same lock file so concurrent processes acquire the same lock |
| `releases/<deploymentId>/` | Compose snapshot, the `.hai/manage.sh` management script, runtime settings, metadata and recovery files. Partial updates merge definitions for unselected services | Kept with the release. The engine stores the images. Check active mounts and recovery references before removing old directories |
| `current` | One line with the latest deployment ID that passed the target's local checks | Replaced atomically at the commit point. Partial updates, recovery and management commands use it to find the release |
| `start.sh`, `stop.sh`, `restart.sh`, `status.sh`, `logs.sh` | Executable entry points installed by `apply.sh` after the target passes its health checks | Run with the deployment account. For example, `./status.sh serv` shows the Serv container in the current release |
| `config/.env.runtime` | Active application environment | Reconciled with the release input and updated on apply. Recovery can restore the old file |
| `managed-secrets.env`, `persistent-backends` | Long-lived managed credentials and bindings for target user, engine storage, backend family and data volumes | Retained across releases. Service removal and automatic recovery preserve persistent bindings. Back them up with the data volumes |
| `steps-<deploymentId>.jsonl`, `result-<deploymentId>.json` | Appended progress and atomically published final outcome | Look up by deployment ID. `diagnostics-<deploymentId>.log` can contain container output, so handle it as a private log |

For example, this line in `steps-20261130-094510-d4e5f6.jsonl` records a `health` step that passed in 2 seconds. Each line is one JSON object. `status` is `passed` or `failed` and `durationSeconds` is time spent on that step.

```json
{"stage":"health","status":"passed","durationSeconds":2}
```

<a id="terminal-result"></a>
<a id="the-deployments-final-outcome"></a>

### Final record from the target script

The `deploymentId` in `result-20261130-094510-d4e5f6.json` matches its filename. `stage` is the last script stage, one of `preflight`, `credentials`, `recover`, `images`, `configuration`, `dependencies`, `start`, `https`, `health` or `complete`. `exitCode` is an integer from 0 to 255 and `durationSeconds` is the total elapsed time in whole seconds.

| `recoveryStatus` | Meaning |
| --- | --- |
| `not-needed` | No recovery was needed |
| `passed` | Previous services and their local HTTP checks passed |
| `failed` | Recovery failed. Inspect the diagnostics for the resulting state |
| `stopped` | With no previous successful release, the script stopped changed services following the failure and retained the data volumes |

```json
{
  "deploymentId": "20261130-094510-d4e5f6",
  "stage": "complete",
  "exitCode": 0,
  "durationSeconds": 42,
  "recoveryStatus": "not-needed"
}
```

The example records local completion on the server. A caller outside the server still checks the registered entry point from its actual client network. Middleware operators own application data backup and restoration. [Release and recovery workflow](../function/deploy.en.md#programmatic-release-verification)

<a id="api-records"></a>

## API responses and verification records

<a id="scan-plan-records"></a>

### Scan results and plans

| Record or field | Contents and purpose |
| --- | --- |
| `ScanResult` | `appName` is the root package name, and `appDir` and `envDir` show where the scan read. `isSvelteKit`, `adapterInstalled` and `nodeAdapterInstalled` describe build prerequisites. `haiModules`, `requiredServices`, `serviceBackends` and `middlewares` show dependencies and selected backends |
| `MiddlewareRequirement` | `service`, `backend`, `source`, `configName`, `configPath`, `envPrefix` and `config`. For example, `db` with `postgresql` uses the `HAI_DB` prefix. `config` may contain secrets |
| Plan `projectName`, `root`, `serviceDir`, `environment` and `target` | For example, `orders-test` is the target project. `root` is the project root and `serviceDir` is the directory that owns service configuration and dependencies. `target` identifies the provider and applicable host, directory, engine and entry point |
| Plan `artifact`, `selected` and `retained` | Docker artifact path, version, build ID, image references and verified checksums. Lists of selected and retained services |
| Plan `containers`, `composeManagedServices`, `logicalVolumes` and `middleware` | Expected runtime objects, logical volumes and middleware actions |
| Plan `configuration`, `baseline` and `recovery` | File paths and variable names. `baseline.state` is `not-inspected`, `verified`, `missing` or `unavailable`. Recovery information identifies the previous successful release and the volume retention policy |

This excerpt shows a Docker plan for the `orders` test environment. `artifact.verified` records the local artifact check. `baseline.state` shows that remote inspection is still pending.

```json
{
  "projectName": "orders-test",
  "environment": "test",
  "artifact": {
    "buildId": "20261130-093015-a1b2c3-1.2.3",
    "verified": true
  },
  "selected": [
    "serv"
  ],
  "retained": [],
  "baseline": {
    "required": false,
    "state": "not-inspected"
  }
}
```

<a id="deployment-results"></a>

### Deployment and provisioning results

The bundle or platform provides `DeployResult.deploymentId`. `url` is the application entry point and is empty when only packaging. `envVarsSet` contains names of variables set by delivery. For Docker, `provider` identifies the target type, `bundlePath` points to the local archive and packaging adds `instructions`.

| Status | What the caller can confirm |
| --- | --- |
| `ready` | Docker passed its target checks and any configured public probes, or Vercel reported ready. Docker reports `healthCheck` as `passed` or `container-only`. With `container-only`, there was no applicable public HTTP check and verification covered the containers |
| `packaged` | The bundle is ready to hand off. `healthCheck` is `skipped` |
| `building` | Vercel accepted the deployment and readiness was still unconfirmed when polling ended. Continue checking by platform ID |

The `DeployResult` type also allows `error`. The current delivery flow reports terminal errors through `HaiResult.success: false`. A cloud middleware `ProvisionResult` includes `serviceType`, `provisionerName`, `resourceStatus` (`created` or `reused`), `resourceInfo` and `envVars`. For example, a Neon result can record `db`, `neon` and `created`. Treat connection variable values as credentials.

This excerpt is the result of packaging only. Hand the directory containing `bundlePath` and the `deploymentId` to the target operator.

```json
{
  "deploymentId": "20261130-094510-d4e5f6",
  "url": "",
  "status": "packaged",
  "provider": "docker-ssh",
  "healthCheck": "skipped",
  "envVarsSet": [],
  "bundlePath": "/workspace/orders/.hai/orders-test-1.2.3/orders-test-1.2.3.tar"
}
```

<a id="execution-state"></a>
<a id="what-is-known-after-interruption"></a>

### Interruption and recovery records

`DeployCommandState.reason` is `timeout`, `aborted`, `output`, `input`, `spawn`, `exit` or `configuration`. `localTermination` shows whether the local process tree exited (`confirmed`), is unconfirmed (`unknown`) or never started (`not-started`). `remoteExecution` is usually `unknown` after SSH interruption. A complete result for the same ID can establish `finished` and supply `remoteExitCode`, `remoteStage` and `remoteRecovery`.

```json
{
  "reason": "timeout",
  "localTermination": "confirmed",
  "remoteExecution": "unknown",
  "deploymentId": "20261130-094510-d4e5f6",
  "resultFile": "/opt/hai/apps/orders-test/result-20261130-094510-d4e5f6.json"
}
```

In this example, the caller's local process exited and the target script may still be running. Check the terminal result for the same ID at `resultFile`. `DeployRecoveryInfo` separately records the failed `stage`, `projectName`, optional `platformProjectId` and each provisioned resource's service type, provisioner, resource identifier and `created`, `reused` or `unknown` status. Use it to check and preserve resources after a failure.

<a id="verification-result"></a>

### Independent verification result

`verifyDeployment()` returns a `DeployReleaseVerificationResult` for the requested ID. The terminal receipt uses the fields from the target script's final record.

| `status` | Fields and meaning |
| --- | --- |
| `pending_verify` | `deploymentId`. Evidence is insufficient to identify the running release. Continue checking the same ID |
| `failed` | `deploymentId` and `receipt`. For example, the first deployment failed, the server has no successful baseline and the terminal outcome could be confirmed |
| `succeeded` | `deploymentId`, `receipt` and `proof`. The public health endpoint, current release and running image identity checks passed for this deployment |
| `restored` | `deploymentId`, `receipt` and `proof`. The requested change failed and the evidence confirms the previous release is running |

After an update fails and recovery restores the old release, the outer `deploymentId` might be `20261130-094510-d4e5f6` and `proof.deploymentId` would be the still-running `20261130-090000-112233`. `proof.runtime` is the actual engine. `proof.images` records `reference`, `imageId` and `archiveSha256` by role. `imageId` is the SHA-256 of the image configuration content and `archiveSha256` is the SHA-256 of the entire local image archive. Callers retain the trusted input and its verification result together. [Staged execution and verification](../function/deploy.en.md#programmatic-release-verification)
