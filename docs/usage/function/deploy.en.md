# @h-ai/deploy API Reference

[简体中文](deploy.md) · [English](deploy.en.md) · [日本語](deploy.ja.md) · [README](../../../packages/deploy/README.en.md)

[Quick start](#quick-start) · [API reference](#api-reference) · [Configuration](../configuration/deploy.en.md) · [Data structures](../data/deploy.en.md)

[Inspect a project](#lifecycle) · [Review the plan and artifacts](#read-only-plan) · [Deploy the app](#delivery)

`@h-ai/deploy` runs on Node.js. It scans application dependencies and environment settings, checks built artifacts, and packages a Docker delivery or publishes a prebuilt Vercel app. Different operators can plan, package, execute and verify a release in separate steps.

<a id="module-dependencies"></a>

## Dependencies

| Dependency | Purpose | When required | Setup order |
| --- | --- | --- | --- |
| Node.js | Run the SDK and CLI | SDK and CLI | Use a supported Node.js version (`^22.23.4`, `^24.22.1` or `^26.12.1`) and install Deploy on the operator machine |
| `@h-ai/core`, `@h-ai/api-contract` and `@h-ai/crypto` | Configuration, diagnostics, delivery contracts and managed entry points | Installed with Deploy | Deploy calls these dependencies. Use its SDK helpers directly |
| pnpm lockfile | Identify runtime dependencies and adapters from actual importers | Scanning, planning and delivery | Install project dependencies first. Provide a `pnpm-lock.yaml` with the relevant workspace importer |
| `@h-ai/cli` | Build image artifacts, read project settings and run the deployment wizard | `hai build` or `hai deploy` | Use the CLI installed with the scaffold or install it for your project |
| Docker or Podman, packaging tools and OpenSSH | Export images, create tar archives and deliver via SSH | Docker image build and packaging use the relevant tools. Online execution and remote inspection use SSH | Start the local engine and install `tar`. Prepare the target account, host key and connection settings for online delivery. The POSIX upload script also uses `mktemp` and `sha256sum` or `shasum`. PowerShell uses `Get-FileHash` |
| Target Linux engine and Compose | Import, start, probe and recover containers | Applying a Docker release | Prepare local Docker Compose v2 or Podman with podman-compose 1.6.0 or later, `sh`, `tar`, `sha256sum`, `awk`, `curl`, `flock`, `mktemp`, GNU `realpath` with `-m` and GNU `mv` with `-T`. Provide a writable release directory and engine access |
| Vercel and cloud service accounts | Publish a prebuilt app or provision middleware | When using the platform or provisioner | Prepare the credentials first. For SvelteKit on Vercel, configure `@sveltejs/adapter-vercel` and build the app |

## Quick start

Run `pnpm add -D @h-ai/deploy` in a pnpm project with dependencies installed. Save the example as `scan-release.mts` and run `node scan-release.mts`. In a workspace, pass the actual service directory, for example `node scan-release.mts packages/orders-serv`.

```ts
import { deploy } from '@h-ai/deploy'

const appDir = process.argv[2] ?? process.cwd()
// Scan the given service directory. On success, print the required service types.
const scanned = await deploy.scan(appDir)
if (!scanned.success)
  throw new Error(scanned.error.message, { cause: scanned.error })
process.stdout.write(JSON.stringify(scanned.data.requiredServices) + '\n')
```

An orders backend configured for PostgreSQL can return `["db"]`. Run read-only scans directly. To publish through the SDK, initialize the target and close the module when the operation finishes. [Scan output](../data/deploy.en.md#scan-plan-records)

## API Reference

<a id="lifecycle"></a>

### Scan a project and initialize a target

In a workspace, Deploy scans the service directory for dependencies and configuration. It derives the release identity from `package.json.name` at the project root. The scanner finds middleware through runtime dependencies in the lockfile and can use build dependencies to detect adapters. It respects application settings for local SQLite, memory and disabled backends.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `deploy.scan(appDir, options?)` | Read dependencies, environment and middleware | `appDir` is the actual service directory. `options.environment` requires the matching environment file when specified and tries `prod` when omitted. `options.envDir` overrides the default environment directory | `Promise<HaiResult<ScanResult>>` | `await deploy.scan(appDir, { environment: 'test' })` |
| `deploy.normalizeProjectName(name)` | Get the normalized name used for images and deployment resources | `name` is the root package name, optionally npm-scoped | `string`. The name drops the scope and normalizes to lowercase. Throws if no usable characters remain | `deploy.normalizeProjectName('@demo/orders')` |
| `DeployConfigSchema.safeParse(input)` | Validate the full provider, provisioner and container config | Candidate `deploy` object without the wrapper | Zod result. Successful data includes defaults | `DeployConfigSchema.safeParse(configInput)` |
| `ProviderConfigSchema.safeParse(input)` | Validate a provider and its entry point separately | Complete `provider` object | Zod result. Successful data contains the parsed target | `ProviderConfigSchema.safeParse(configInput.provider)` |
| `deploy.init(config)` | Validate the target and prepare the workflow, authenticating configured providers and provisioners | Required `DeployConfigInput`. Defaults are listed on the configuration page | `Promise<HaiResult<void>>`. A failed initialization preserves the previous usable configuration | `await deploy.init(configInput)` |
| `deploy.config` | Read the active parsed configuration | Read-only property | `DeployConfig` or `null`. May include credentials | `deploy.config?.provider.type` |
| `deploy.isInitialized` | Check whether the workflow is available | Read-only property | `boolean` | `if (deploy.isInitialized) { /* ... */ }` |
| `deploy.close()` | Clear the active workflow | No arguments. Call when in-flight work is complete | `Promise<void>`. Started operations complete independently | `await deploy.close()` |

`deploy.config` is an independent snapshot. Editing nested ports or service settings leaves the deployment target unchanged. Pass new settings to `deploy.init()` to switch targets.

#### Scenario: Check an SDK target without reaching a server

This checks the settings for an offline orders bundle. Pass the candidate `input` from the configuration wizard. The Docker configuration in this example can initialize without SSH. With cloud accounts configured, `init()` can reach those services.

```ts
import { DeployConfigSchema, deploy } from '@h-ai/deploy'

export async function inspectTarget(input: unknown) {
  // Apply configuration defaults. Return the Zod issue paths if the input is invalid.
  const parsed = DeployConfigSchema.safeParse(input)
  if (!parsed.success)
    return { issues: parsed.error.issues.map(issue => issue.path.join('.')) }
  // Prepare the workflow with the parsed configuration and check for initialization failure.
  const initialized = await deploy.init(parsed.data)
  if (!initialized.success)
    throw new Error(initialized.error.message, { cause: initialized.error })
  try {
    // Read the active lifecycle state and provider type for inspection.
    return { initialized: deploy.isInitialized, provider: deploy.config?.provider.type }
  }
  finally {
    // Clear this workflow. close resolves without a data payload.
    await deploy.close()
  }
}
```

The HTTP offline configuration returns `{ initialized: true, provider: 'docker-ssh' }`. Read real connection settings from trusted configuration in production. [Offline HTTP configuration](../configuration/deploy.en.md#offline-http)

<a id="delivery"></a>

### Plan, package and publish existing artifacts

Docker uses CLI `image` artifacts. Vercel uses version `3` of `.vercel/output`. SDK plans and deliveries take prebuilt artifacts as input. To build an image and publish in one command, use `hai deploy --build`. The CLI takes the batch from that invocation's build receipt. [CLI build and deploy options](cli.en.md#deployments)

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `deploy.createDeploymentPlan(appDir, input, options?)` | Inspect service scope, target, artifact and baseline | `appDir` is the service directory and `input` is the target config. `options` includes environment, artifact and scope settings from the table below, and `inspectRemote` (default `false`) | `Promise<HaiResult<…>>`. The plan contains paths and variable names. An unsuccessful remote inspection reports baseline `unavailable` | `await deploy.createDeploymentPlan(appDir, input, { artifactDir })` |
| `deploy.deployApp(appDir, options?)` | Prepare middleware and deliver a Docker bundle or upload Vercel output | Call `init` first. `appDir` is the service directory. See the options below | `Promise<HaiResult<DeployResult>>`. Success has status `ready`, `packaged` or `building`. An uninitialized workflow or failed release returns an error | `await deploy.deployApp(appDir, { artifactDir, bundleOnly: true })` |

##### SDK deployment options

| Field | Default and applicability | Purpose |
| --- | --- | --- |
| `environment`, `envDir` | Mode from initialization and the automatically detected directory | Override the mode or the environment file directory. An explicit mode requires its file |
| `artifactDir` | Docker defaults to the batch in the project's `.hai/build/docker/latest` | Select the verified image batch directory |
| `selectedServices` | Complete artifacts default to all applicable services. Partial artifacts default to their image roles | Docker selects a non-empty list of service names, such as `['web']`. A partial update requires a previous successful full release |
| `serviceModes` | Each entry is `default`, `custom` or `keep`, with `default` as the fallback | Select by environment prefix or service name. The prefix takes precedence. Unselected or skipped middleware retains its connections |
| `skipMiddleware` | `false` | Skip middleware provisioning and selection. The application still needs its dependencies |
| `runtime` | `auto`, `docker` or `podman` | Select the operator machine's engine for preparing dependency images. `provider.remote.runtime` selects the server engine |
| `imageSource`, `proxy` | Official image sources and inherited proxies | Used when preparing missing dependency images. See [download settings](#download-settings) |
| `bundleOnly` | `false`, Docker only | Produce a local bundle without opening an SSH connection to the target |
| `output` | Generates a `.tar.gz` identified by project, deployment ID and version | Choose archive location and name for Docker. Accepts `.tar` or `.tar.gz`. The result gives the final path. An existing delivery directory with the same name causes an error |
| `onProgress` | Optional | Receives reached stages from `packaging`, `preflight`, `images`, `dependencies`, `start`, `https`, `health` and `complete`. Show progress from the callback and use the result to determine the outcome |

<a id="detailed-workflow"></a>
<a id="read-only-plan"></a>

#### Scenario: Check a read-only deployment plan

Prepare a full image batch and `.env.test` for the orders service. The plan uses the execution path's artifact checks, selected services and volume definitions. Logical volumes show the declarations for the full topology, including any retained volumes.

```sh
mkdir -p .hai
hai build --target image --json > .hai/orders-build.json &&
  artifact_dir=$(node -p "require('./.hai/orders-build.json').artifactDir") &&
  hai deploy --env test --plan --artifact-dir "$artifact_dir"
```

Run these commands at the project root with the installed `hai` command, or use `pnpm exec hai`. Confirm the `projectName` is `orders-test`, then check `serviceDir`, `artifact.buildId`, `selected` and `retained`. Add `--inspect-remote` to the same plan command to check the remote baseline with an existing SSH connection. The default checks only local inputs. Remote inspection reads `current` and the Compose definition of the successful release. A partial deployment checks the baseline again on execution. [Plan fields](../data/deploy.en.md#scan-plan-records)

<a id="offline-delivery"></a>

#### Scenario: Package a release for an isolated host

This example uses a full artifact that already exists on the build machine. Prepare an engine and dependency images for packaging, and the target Linux engine with port `8080` available. In the flow below, the caller prepares the artifact and bundle. The target script imports and verifies the release. The plan checks artifacts that are already built.

![Docker release workflow showing the plan, bundle preparation, startup, verification and the response to a failure](../images/function-deploy-delivery.en.svg)

```ts
import { deploy } from '@h-ai/deploy'

export async function packageOrders(appDir: string, artifactDir: string, output: string) {
  // Initialize the HTTP target on port 8080. SSH is optional for this offline target.
  const initialized = await deploy.init({
    environment: 'test',
    provider: { type: 'docker-ssh', expose: { hostPort: 8080 } },
  })
  if (!initialized.success)
    throw new Error(initialized.error.message, { cause: initialized.error })
  try {
    // Check the test build batch and package it. Stop delivery if packaging fails.
    const packaged = await deploy.deployApp(appDir, { artifactDir, bundleOnly: true, output })
    if (!packaged.success)
      throw new Error(packaged.error.message, { cause: packaged.error })
    if (packaged.data.status !== 'packaged' || !packaged.data.bundlePath)
      throw new Error('Expected a deployment bundle')
    return { id: packaged.data.deploymentId, path: packaged.data.bundlePath }
  }
  finally {
    // Close the workflow used by this operation.
    await deploy.close()
  }
}
```

Pass the `artifactDir` from the previous scenario and a local output name such as `.hai/orders-test.tar`. On success, hand off the entire directory at the returned location. When the machines can connect, the operator runs `deploy.sh` on Linux or macOS or `deploy.ps1` on Windows to upload and start the release. For isolated hosts, transfer the delivery through approved media and apply it on the target as described in `APPLY.txt`. The equivalent CLI invocation is `hai deploy --env test --yes --bundle-only --artifact-dir "$artifact_dir"`. [Bundle contents](../data/deploy.en.md#deployment-bundle) · [Offline delivery and target prerequisites (Chinese)](../configuration/delivery.en.md#offline)

<a id="online-delivery"></a>

#### Scenario: Publish a complete release, then update Web

Configure the host and authentication for the selected mode. Check the artifact with the plan above and run `hai deploy --env test --yes --artifact-dir "$artifact_dir"`. A first installation uses complete images and the full release scope. After success, visit the returned URL and the application's health route. To update the browser app alone, build with `hai build --target image --images web --json`, then plan and publish that batch with `--services web`. Keep the deployment project, entry layout, Web path and existing dependencies consistent. Use a full release for container topology, TLS mode or path changes.

A full Serv and Web topology uses a same-origin API proxy. Apply prepares the proxy and runtime files for the release. Middleware operators own application migrations, external data and data volumes. Deployment recovery restores deployment-managed configuration and services. A failed public HTTP check can occur after the server has committed `current`. In that case, query by deployment ID. [Deployment and recovery operations (Chinese)](../operations/deployment.en.md) · [Verify by receipt](#programmatic-release-verification)

<a id="vercel-delivery"></a>

#### Scenario: Upload a prebuilt Vercel site

Build the site with a configured adapter. Prepare `.env.prod` and the private token. The CLI uses `hai deploy --env prod --plan` to check the prebuilt output and `hai deploy --env prod --yes` to deliver. With the SDK, initialize the same target and call `deploy.deployApp(appDir)`. `ready` means the platform reported ready. For `building`, keep checking by deployment ID. A terminal platform failure retains an ID when available. If project variable synchronization fails partway through, check the variables and resources already recorded on the platform before proceeding. [Vercel configuration](../configuration/deploy.en.md#vercel-prebuilt) · [Results and states](../data/deploy.en.md#deployment-results)

<a id="provisioning"></a>

### Provision cloud resources separately

`deployApp` determines what to provision for the release from the scan, service selection and `default` modes. For a separate operation, supply a project name and service scope and check which resources were created or reused.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `deploy.provisionAll(projectName, services?)` | Run the initialized infrastructure provisioners | `projectName` names the resources. `services` is a `ServiceType[]`. Omission runs all configured provisioners. `[]` runs none | `Promise<HaiResult<ProvisionResult[]>>`. A failure may include processed resources and ones requiring lookup | `await deploy.provisionAll('orders-prod', ['db'])` |

#### Scenario: Provision PostgreSQL for production orders

Configure the Neon credentials in `services.db`. After initialization, request only the database. The operation can access a real account and create resources. Store returned connection values privately and use the resource identifier to check its status on the platform. [Cloud provisioner settings](../configuration/deploy.en.md#services)

```ts
import { type DeployConfigInput, deploy } from '@h-ai/deploy'

export async function provisionDatabase(input: DeployConfigInput) {
  // Initialize and authenticate the provisioners using the supplied settings.
  const initialized = await deploy.init(input)
  if (!initialized.success)
    throw new Error(initialized.error.message, { cause: initialized.error })
  try {
    // Provision db for orders-prod. Extract resource recovery records on failure.
    const provisioned = await deploy.provisionAll('orders-prod', ['db'])
    if (!provisioned.success)
      return { code: provisioned.error.code, recovery: deploy.getDeployRecovery(provisioned.error) }
    // Each result includes connection credentials for the caller to store privately.
    return { resources: provisioned.data }
  }
  finally {
    // Close the workflow used for provisioning.
    await deploy.close()
  }
}
```

<a id="credentials"></a>

### Manage private credentials on the operator machine

The local user running the command owns the credentials file. Project-specific secrets can also come from the selected mode's private environment file. The local credential APIs work before provider initialization.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `deploy.credentials.getPath()` | Find the credentials file | No arguments | `string`. The current user's `~/.hai/credentials.yml` | `deploy.credentials.getPath()` |
| `deploy.credentials.load()` | Use saved credentials as defaults for the process environment | No arguments. Existing process variables and their parent overrides take precedence | `HaiResult<string[]>`. Success lists recognized names from the file | `deploy.credentials.load()` |
| `deploy.credentials.save(key, value)` | Store one local credential | `key` is an `HAI_DEPLOY_*` name and `value` is a string supplied by the operator | `HaiResult<void>` | `deploy.credentials.save('HAI_DEPLOY_PROVIDER_TOKEN', token)` |
| `deploy.credentials.saveAll(entries)` | Merge a set of credentials into the file | `entries` is a `Record<string, string>` with `HAI_DEPLOY_*` names | `HaiResult<void>`. Other credentials are retained | `deploy.credentials.saveAll(entries)` |

#### Scenario: Save a deployment token for the next CLI run

Accept the actual token from a private input and call `deploy.credentials.save('HAI_DEPLOY_PROVIDER_TOKEN', token)`. Success persists it locally and updates the running process. To rotate multiple values, call `saveAll(entries)`. On POSIX platforms the replacement file has mode `0600`. A new CLI process loads credentials on delivery and gives values already supplied by the project and process precedence. If a read or save fails, use `getPath()` to find the file and check its permissions or YAML format. [Record format and precedence](../data/deploy.en.md#environment-records)

<a id="environments"></a>

### Load, merge and save deployment environment variables

Environment helpers use the directory and mode supplied by the caller. They can read a section of `hai.json` or runtime YAML settings. `values` and connection objects can include secrets. Select only the fields needed for diagnostics.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `deploy.loadDeploymentEnvironment(options)` | Read variable layers for a mode | `options.environment` and `envDir` are required. `requireFile` defaults to `true`. Set it to `false` to allow a missing mode file | `HaiResult<DeploymentEnvironment>` | `deploy.loadDeploymentEnvironment({ environment: 'test', envDir })` |
| `deploy.mergeEnvironmentLayers(layers, prefix?)` | Merge environment sources | `layers` is an array of records from lowest to highest priority. Omit `prefix` for all variables or provide it to select the matching key and underscore-prefixed children | Merged `Record<string, string>` | `deploy.mergeEnvironmentLayers([base, overrides], 'HAI_DB')` |
| `deploy.loadDeploymentConfig(name, path, values)` | Read settings and resolve overrides | Required module `name`, JSON or YAML file `path` and variable map `values`. JSON selects the matching top-level section | `HaiResult<Record<string, unknown>>`. The caller validates with the target schema | `deploy.loadDeploymentConfig('deploy', configPath, environment.values)` |
| `deploy.saveDeploymentEnvironment(environment, values, options?)` | Save variables for the selected mode | Required environment snapshot and variable map. See options below | `HaiResult<string[]>`. Success lists keys saved by the call | `deploy.saveDeploymentEnvironment(environment, { HAI_DB_HOST: 'db.intranet.example' })` |
| `deploy.saveMiddlewareEnvironment(environment, options)` | Save a selected middleware connection | Required environment snapshot and service directory, backend and config location. See options below | `HaiResult<string[]>`. A full connection replaces previous connection fields in the mode | `deploy.saveMiddlewareEnvironment(environment, { appDir, requirement, backend: 'postgresql', configuration })` |

<a id="deployment-environment-options"></a>

##### Save options

| Field | Default and applicability | Purpose |
| --- | --- | --- |
| `saveDeploymentEnvironment.options.private` | `false` | By default, recognized secrets go to the private layer. Set `true` to place all values in `.env.<mode>.local` |
| `saveDeploymentEnvironment.options.replace` | Empty list | Remove each listed key and its underscore children from the mode's shared and private files before saving |
| `saveMiddlewareEnvironment.options.appDir`, `requirement` and `backend` | Required | Service directory, middleware requirement from the scan and selected backend |
| `saveMiddlewareEnvironment.options.configuration` and `updates` | Optional. The connection can be omitted before cloud provisioning | Complete connection object and additional variables to save with it. Disabling LDAP preserves its existing connection |

If a later environment write fails, Deploy restores replaced environment files and ignore rules in reverse order. Check `error.ext?.rollbackIncomplete` if restoration could not finish. Use retained private copies for manual inspection. `saveMiddlewareEnvironment` can also add a configuration node to application YAML before it saves the environment. On failure, inspect that YAML and the mode files. [Save and rollback records](../data/deploy.en.md#environment-records)

#### Scenario: Set an existing database hostname for test

Use the orders project's environment directory with the other connection parameters already in `.env.test`. Set the hostname for test and supply credentials through private configuration or secret injection.

```ts
import { deploy } from '@h-ai/deploy'

export function setTestDatabaseHost(envDir: string) {
  // Load .env.test and its overrides. Return failure if the mode file is missing.
  const loaded = deploy.loadDeploymentEnvironment({ environment: 'test', envDir })
  if (!loaded.success)
    return loaded
  // Save the hostname in the shared layer. Success lists the keys written.
  const saved = deploy.saveDeploymentEnvironment(loaded.data, { HAI_DB_HOST: 'db.intranet.example' })
  if (!saved.success)
    return saved
  return saved.data
}
```

Success returns `['HAI_DB_HOST']`. Reload the test environment to verify the effective hostname, then inspect the application, middleware and config locations with a read-only plan. Apply the appropriate release to update the deployed app's runtime environment. [Variable sources and when changes take effect](../configuration/deploy.en.md#configuration-sources)

<a id="middleware-fields"></a>

### Validate middleware connection selections

Use scanned requirements to find the database, cache, storage, email, SMS, vector store or LDAP. The wizard's `default` mode uses the application's default handling and available provisioners. `custom` uses an explicit choice and `keep` retains a connection already configured for the mode. Applications can use the same field checks.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `DEPLOY_MIDDLEWARE` | Look up backends and their fields | Index by `db`, `cache`, `storage`, `email`, `sms`, `vecdb` or `ldap` | `Record<ServiceType, MiddlewareBackend[]>` with fields, provisioners and container support | `DEPLOY_MIDDLEWARE.db.find(item => item.backend === 'postgresql')` |
| `deploy.describeMiddlewareBackend(backend)` | Describe the backend's purpose | A catalog entry or an object with `purpose` | Localized purpose text | `deploy.describeMiddlewareBackend(backend)` |
| `deploy.canKeepMiddleware(requirement, backend, environment)` | Check whether a mode can retain that backend | Requires the scan requirement, catalog backend and environment snapshot | `boolean` based on explicit settings and required connection values | `deploy.canKeepMiddleware(requirement, backend, environment)` |
| `deploy.validateMiddlewareField(options)` | Validate input for a connection field | Input string `value`, field definition `field` and backend name `backend` | `boolean` | `deploy.validateMiddlewareField({ value: '5432', field, backend: 'postgresql' })` |
| `deploy.parseMiddlewareField(options)` | Convert form input to a configuration value | Same as validation, with optional `managed` (default `false`) | `HaiResult<unknown>`. Data follows the field type. An allowed empty input returns `undefined` | `deploy.parseMiddlewareField({ value: '5432', field, backend: 'postgresql' })` |

<a id="middleware-field-options"></a>

##### Field definition

`MiddlewareField.name` identifies the field. `defaultValue` is the literal form default. `required`, `secret` and `managed` indicate required, private and finalized on the target. `kind` is `port`, `boolean`, `number` or `url`. Ports are 1–65535. Numeric fields may have a `minimum` and `maximum`. Parsing with `managed: true` lets a managed secret remain unset until generated. To retain a connection, the selected mode explicitly declares the backend and required public fields. Secrets may come from the merged environment.

#### Scenario: Parse the PostgreSQL connection port

Read the PostgreSQL field definition from the catalog and check the operator's input. `5432` produces the number `5432`. `70000` produces a field error. Use the catalog definitions to parse the other connection fields.

```ts
import { DEPLOY_MIDDLEWARE, deploy } from '@h-ai/deploy'

export function parsePostgresPort(value: string) {
  // Look up the port constraints for the PostgreSQL connection.
  const backend = DEPLOY_MIDDLEWARE.db.find(item => item.backend === 'postgresql')
  const field = backend?.fields.find(item => item.name === 'port')
  if (!backend || !field)
    throw new Error('PostgreSQL port field is unavailable')
  // Parse the input for this backend. Preserve the field error for an out-of-range port.
  const parsed = deploy.parseMiddlewareField({ value, field, backend: backend.backend })
  if (!parsed.success)
    return parsed
  return parsed.data
}
```

<a id="download-settings"></a>

### Select an image source and download proxy

These settings are for subprocesses that prepare images on the operator machine. The container engine has its own pull and proxy settings. The CLI resolves project defaults and command overrides and passes them to Deploy. [CLI download settings](../configuration/cli.en.md#download-settings)

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `deploy.resolveImageReference(reference, source?)` | Map an image reference to the selected pull source | `reference` is the original reference. `source.type` is `official` (default), `cn` or `custom` | `string`. Invalid input or a missing required mapping throws an `Error` | `deploy.resolveImageReference('nginx:1.28', source)` |
| `deploy.resolveDownloadProxy(config?)` | Produce proxy variables for a download subprocess | `config.mode` is `inherit` (default), `system`, `custom` or `none` | `Record<string, string>` with upper- and lowercase variable names. Invalid configuration or unavailable system proxy settings throw an `Error` | `deploy.resolveDownloadProxy({ mode: 'none' })` |

Use a single image reference such as `nginx:1.28`. Both the original and mapped references must be free of leading hyphens, whitespace and empty path segments. Bundle preparation checks the original reference before looking in the local image cache.

`cn` has mappings for Docker Hub and GHCR. In `custom`, `registries` maps each source registry host to its HTTPS mirror host and optional path. `inherit` prefers uppercase process variables. `system` reads static Windows or macOS proxy settings. `custom` requires an HTTP(S) `url` without authentication. `none` clears the proxy variables. Optional `bypass` is a comma-separated list of exceptions and applies to modes that use a proxy.

#### Scenario: Use an internal mirror and direct network access for one bundle

```ts
import { deploy } from '@h-ai/deploy'

// Add the library path for the official Docker Hub image and map to the internal mirror.
const image = deploy.resolveImageReference('nginx:1.28', {
  type: 'custom',
  registries: { 'docker.io': 'mirror.example.com/docker.io' },
})
// Clear proxy variables for the subprocess that downloads directly.
const environment = deploy.resolveDownloadProxy({ mode: 'none' })
process.stdout.write(JSON.stringify({ image, noProxy: environment.NO_PROXY }) + '\n')
```

The example prints `mirror.example.com/docker.io/library/nginx:1.28` and an empty `noProxy`. Replace the sample host with a mirror your build network can reach. Pass the resolved settings to the download command or pass the source options to `deployApp`.

<a id="artifacts-recovery"></a>

### Check artifact digests and diagnose failures

The build manifest and the tar contents have separate checks. Business operations return failures through `HaiResult`. Check `success` before reading `error.code` and `error.message`. Read the recovery record when you need to look up the resulting state.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `DeploymentArtifactSchema.safeParse(input)` | Validate the shape of the image manifest | Candidate manifest object | Zod result. Success confirms the structure | `DeploymentArtifactSchema.safeParse(manifest)` |
| `deploy.artifactChecksum(file, signal?)` | Stream a file to compute its SHA-256 | Local file path and optional `AbortSignal` | `Promise<string>`. Read failures or cancellation throw | `await deploy.artifactChecksum(bundlePath)` |
| `deploy.readDeploymentArtifact(directory, signal?)` | Verify the manifest and adjacent image tar files | Batch directory and optional `AbortSignal` | `Promise<DeploymentArtifact>`. Missing files, invalid manifests or a digest mismatch throw | `await deploy.readDeploymentArtifact(artifactDir)` |
| `HaiDeployError` | Identify failures by stable code | Public definitions such as `CONFIG_ERROR`, `NOT_INITIALIZED`, `REMOTE_COMMAND_FAILED` and `HEALTH_CHECK_FAILED` | Each definition supplies a `code` and other fields | `error.code === HaiDeployError.CONFIG_ERROR.code` |
| `deploy.getDeployCommandState(error)` | Extract local and remote command status | `HaiError` from the failure branch | `DeployCommandState` or `undefined` | `deploy.getDeployCommandState(result.error)` |
| `deploy.getDeployRecovery(error)` | Extract provisioning and deployment recovery details | `HaiError` from the failure branch | `DeployRecoveryInfo` or `undefined` | `deploy.getDeployRecovery(result.error)` |

#### Scenario: Verify an image batch before handing it off

Take `artifactDir` from the build receipt. Call `await deploy.readDeploymentArtifact(artifactDir)` and compare its `buildId` and application roles with the delivery record. If the read fails or a digest differs, stop the handoff and check the artifact source. After archiving, use `artifactChecksum(file)` to confirm the archive digest.

On command failure, read the execution state from the error. If the local process exited and the remote status is `unknown`, query `resultFile` for the original deployment ID. If the server completed but the public probe failed, check the DNS, port and health route from the actual entry point. Look up any `unknown` resource from a provisioning error by its identifier. [Interruption and terminal records](../data/deploy.en.md#execution-state)

<a id="programmatic-release-verification"></a>

### Execute and verify a staged release by receipt

When automation separates build, packaging, transfer and verification, verify the build receipt against the trusted project and persist the bundle and target before starting. Use a Docker SSH target with an explicit Docker or Podman engine, an absolute `knownHostsFile` that already contains the host key and strict checking enabled. With key authentication, supply an absolute `identityFile`. The executor uses the recorded key to verify the host. Before opening the connection, save the target, deployment ID and absolute bundle and image paths and digests. The verifier uses this same record. [Receipt, bundle and result fields](../data/deploy.en.md#artifact-manifest)

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `deploy.buildReceipt(projectDir, projectName, manifest)` | Format the same receipt as a CLI image build | Required project directory, root package name and complete manifest object | `HaiResult<BuildReceipt>`. Success contains absolute paths derived from the project and the manifest | `deploy.buildReceipt(projectDir, 'orders', manifest)` |
| `deploy.verifyBuildReceipt(stdout, expected)` | Verify the CLI receipt and artifacts on disk | `stdout` is the single-line JSON receipt. `expected` comes from a trusted project and build request | `Promise<HaiResult<BuildReceipt>>`. Verifies paths, source constraints, manifest and image digests | `await deploy.verifyBuildReceipt(stdout, expected)` |
| `deploy.executeBundle(input, options?)` | Verify, upload and apply a registered bundle once | `input` is `DeployBundleExecution`. `options.signal` can cancel local work | `Promise<HaiResult<{ deploymentId: string }>>`. Following an SSH interruption, inspect the original ID | `await deploy.executeBundle(input, { signal })` |
| `deploy.verifyDeployment(input, options?)` | Check target, entry point and running images by ID | `input` is `DeployReleaseVerification`. `options.signal` can cancel the query | `Promise<HaiResult<DeployReleaseVerificationResult>>` with `pending_verify`, `failed`, `succeeded` or `restored` | `await deploy.verifyDeployment(input, { signal })` |

##### Receipt and release inputs

| Input | Requirements, defaults and purpose |
| --- | --- |
| `BuildReceiptExpectation.projectDir`, `projectName` | Required. Absolute trusted project root and project package name |
| `BuildReceiptExpectation.appVersion`, `sourceCommit`, `cleanSource`, `platform`, `imageRoles` and `complete` | Optional constraints for version, commit, clean source, platform, exact image roles and complete build. Omission skips the corresponding check |
| `BuildReceiptExpectation.signal` and `onIdentified` | Optional cancellation and registration callback. After receipt paths and basic identity are checked, the callback can record this batch. Returning `false` rejects the receipt. File checks follow |
| `DeployBundleExecution.deploymentId`, `bundlePath`, `bundleSha256` and `target` | Required deployment ID from packaging, absolute private archive path and SHA-256, and fixed target with `projectName` and parsed `provider` |
| `DeployReleaseVerification.target`, `release` and `previous` | Required fixed target and frozen release. On update, pass an optional frozen previous release to verify recovery. Each has `deploymentId` and `images`. Each image has `role`, `reference`, `archivePath` and `archiveSha256` |
| `DeployReleaseVerification.healthUrl`, `caFile` and `prepareImages` | Required `healthUrl` with the registered public origin and actual health path. Credentials, queries and fragments are prohibited. Optional `caFile` is the absolute path to a private CA certificate for HTTPS. The optional callback prepares private image archives for the ID being verified |

#### Scenario: Launch once and verify the same deployment ID

The orders release automation uses `hai build --target image --json` to obtain a receipt. Package the release as above and store the private archive digest with `artifactChecksum(bundlePath)`. Supply the fixed engine and SSH target when packaging so the bundle matches the execution record. Store the inputs below in caller-managed private storage and pass them to the execution and verification steps. The target holds a file lock during release and recovery. The caller independently checks the public endpoint afterward.

![The caller saves the release inputs, the target applies under a lock, and the verifier checks the same ID, entry point and running images](../images/function-deploy-release-verification.en.svg)

```ts
import type { DeployBundleExecution, DeployReleaseVerification } from '@h-ai/deploy'
import { join } from 'node:path'
import { deploy } from '@h-ai/deploy'

export async function freezeImages(stdout: string, projectDir: string, deploymentId: string) {
  // Verify a complete Linux backend build for orders before recording any archive paths.
  const verified = await deploy.verifyBuildReceipt(stdout, {
    projectDir,
    projectName: 'orders',
    complete: true,
    imageRoles: ['serv'],
    platform: 'linux/amd64',
  })
  if (!verified.success)
    throw new Error(verified.error.message, { cause: verified.error })
  return {
    deploymentId,
    images: verified.data.manifest.images.map(image => ({
      role: image.name,
      reference: image.imageRef,
      archivePath: join(verified.data.artifactDir, image.file),
      archiveSha256: image.sha256,
    })),
  }
}

export async function launchPersistedBundle(input: DeployBundleExecution, signal?: AbortSignal) {
  // Upload the recorded archive. Preserve its ID and validated command state if SSH fails.
  const launched = await deploy.executeBundle(input, { signal })
  if (!launched.success) {
    const state = deploy.getDeployCommandState(launched.error)
    return { deploymentId: input.deploymentId, errorCode: launched.error.code, state }
  }
  return { deploymentId: launched.data.deploymentId }
}

export async function checkPersistedRelease(input: DeployReleaseVerification, signal?: AbortSignal) {
  // Check the server result, public health route and images for the same ID. Invalid inputs return an error.
  const checked = await deploy.verifyDeployment(input, { signal })
  if (!checked.success)
    throw new Error(checked.error.message, { cause: checked.error })
  return checked.data
}
```

Save the `freezeImages` output as `release`. The first query can return `pending_verify`. Keep the original ID and continue read-only checks. The target rejects reapplying an ID that it has already recorded for execution. `succeeded` proves this release and `restored` proves the previous release supplied as input. Keep the records across execution or verification cancellation so another process can continue querying. After verification, clean up temporary archives and logs under your retention policy. Protect the files referenced by active releases, recovery or mounts. [Independent verification result](../data/deploy.en.md#verification-result)
