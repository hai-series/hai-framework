# @h-ai/cli API Reference

[简体中文](cli.md) · [English](cli.en.md) · [日本語](cli.ja.md) · [README](../../../packages/cli/README.en.md)

[Quick start](#quick-start) · [API reference](#api-reference) · [Configuration](../configuration/cli.en.md) · [Data structures](../data/cli.en.md)

[Scaffold an app](#projects) · [Build artifacts](#builds)

Use `hai` to create a project, generate application code, build artifacts, and check how a specific build will be deployed.

<a id="module-dependencies"></a>

## Dependencies

| Dependency | Purpose | When required | Setup order |
| --- | --- | --- | --- |
| Node.js `^22.23.4 \|\| ^24.22.1 \|\| ^26.12.1` | Run the CLI and generated scripts | All commands | Prepare a Node.js version in the supported range first |
| pnpm 12.31.0 | Install the CLI and manage API and Fullstack workspaces | To follow this installation guide, create a workspace, or run `hai deploy` | Install pnpm after Node.js. Choose pnpm for a project that will use `hai deploy`. Run `pnpm install` at the project root before deployment so the target package is in `pnpm-lock.yaml` |
| npm or Yarn Classic | Manage a single-package app that uses that package manager | For single-package apps created with `create -p npm` or `create -p yarn` | Install the selected tool first, then use the generated scripts |
| Project dependencies and build tools | Run the target package's `compile` script and use its routing framework | For development, compilation and use of generated code | Install the project's dependencies. Generators check what the target package declares |
| Podman or Docker | Build and export images, prepare middleware images for an offline bundle, or package Android in a container | For the corresponding container workflows | Start the local engine and configure download sources and proxy settings as needed |
| A Capacitor or Tauri project and its platform tools | Build native installers | `build --target app` or `desktop` | Confirm the native project path. Prepare the Android SDK, Xcode, or Rust and the platform tools required by Tauri |
| `@h-ai/deploy` and a target environment | Preview a plan, prepare an offline bundle, or deliver to the configured platform | `hai deploy`, including `--plan` | Keep deployment tooling when creating the project or run `hai add deploy` and install dependencies. Prepare the target environment file, artifacts and required credentials |

## Quick start

Choose a directory where you can create a project. This example installs the CLI with pnpm and starts a new showcase site named `storefront`. Use `pnpm.cmd` in Windows PowerShell.

```sh
# Install the CLI published under the npm latest tag. Installation errors exit nonzero.
pnpm add -g @h-ai/cli@latest
# Check which hai version is on PATH.
hai --version
# Create storefront with the default website settings and install dependencies.
hai create storefront --type website --package-manager pnpm --defaults --no-git
cd storefront
# Start the dev server and open the local URL printed in the terminal.
pnpm dev
```

If the shell cannot find `hai` after installation, check that pnpm's global executable directory is on PATH. `create --defaults` rejects an existing destination.

<a id="features"></a>

## API Reference

<a id="projects"></a>

### Create and extend projects (`hai create`, `hai add`, `hai init`)

Use `create` to choose a project layout. In an existing Hai project, `add` adds dependencies and missing configuration, and `init` fills in files for declared modules. From the root of a generated API or Fullstack project, `add` and `init` put module dependencies and YAML under the service package.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `hai create [name] [options]` | Generate a project | `name` names the destination directory. Prompts or `--defaults` fill unspecified values | Prints the created path and startup commands. Invalid options, generation, Git or installation errors exit nonzero | `hai create orders --type fullstack --frontends web --defaults --no-install --no-git` |
| `hai add [module] [options]` | Add a module's dependencies and configuration | `module` selects a module ID. Omit it to choose from a list. Installation is enabled by default | Lists new dependencies and support files. Invalid projects, unknown modules and installation errors exit nonzero | `hai add ai --no-install` |
| `hai init [options]` | Fill in configuration and AI guidance for declared modules | Fills in missing files by default. `--force` can regenerate module YAML | Reports file status and additions. Invalid projects and file errors exit nonzero | `hai init` |

<a id="cli-projects-arguments"></a>

##### Creation and setup options

| Argument | Applies to | Defaults and constraints |
| --- | --- | --- |
| `[name]` | `create` | Lowercase ASCII letters, digits and hyphens. With `--defaults`, an omitted name becomes `my-app` |
| `--type <type>` | `create` | `admin`, `website`, `h5`, `api`, `mobile-app`, or `fullstack`. With `--defaults`, an omitted type becomes `admin` |
| `--frontends <targets>` | Fullstack template in `create` | Comma-separated `web`, `app`, `desktop`, or `miniapp`. Defaults to `web,app,desktop`. `miniapp` creates a placeholder package |
| `-p, --package-manager <pm>` | `create` | `pnpm`, `npm`, or `yarn`. API and Fullstack use pnpm. Single-package projects default to the manager detected in the current directory, with npm as the fallback |
| `--defaults` | `create` | Use defaults for unspecified options and fail if the destination exists. Interactive mode can ask for confirmation before replacing it |
| `--no-install` | `create`, `add` | Write files or dependency declarations and skip installation. You can install later from the workspace root |
| `--no-deploy` | `create` | Leave out deployment tooling and the initial `hai.json.deploy` section. Build configuration is still available |
| `--no-git`, `--git-remote <url>` | `create` | Initializes Git by default. To set `origin`, pass an HTTPS URL or `git@host:path` |
| `[module]` | `add` | `iam`, `db` (alias `reldb`), `cache`, `ai`, `storage`, `crypto`, `kit`, `ui`, `deploy`, `vecdb`, `datapipe`, `tools`, `reach`, `feedback`, `scheduler`, `audit`, `payment`, `capacitor`, `api-client` |
| `-f, --force` | `init` | Regenerate YAML for recognized modules in the target package. Deployment configuration and AI guidance still use the fill-missing behavior |

| Template | Generated project |
| --- | --- |
| `admin` | SvelteKit app with sign-in and administration pages |
| `website` | SvelteKit showcase site with an optional static build |
| `h5` | SvelteKit app for mobile browsers |
| `api` | pnpm workspace with a shared contract and standalone Serv app |
| `mobile-app` | Svelte, Vite and Capacitor client for a standalone API |
| `fullstack` | pnpm workspace with a contract, Serv, shared UI, and the selected Web, App or Desktop clients |

<a id="app-checks"></a>

#### Application checks and findings

Open `AGENTS.md` at the project root for the shared rules. The CLI selects guides in `.agents/skills/` by architecture. For example, `mobile-app` includes `hai-core` for public browser settings and `hai-api-contract` for authentication types. Check the owning package's dependencies, development dependencies and active configuration to determine which features are available.

After editing source files, run `pnpm lint` at the project root. It runs `check:app` for dependency direction, translations, list composition and notifications before ESLint. For a focused scan, run `pnpm check:app --base origin/main` with a locally available Git revision. Resource or shared configuration changes broaden the scan.

- Both `ERROR` and `REVIEW` fail the check. Re-exporting a service implementation from a contract package or loading it with a literal `import()` triggers `ARCH001`. Keep the implementation in the service and declare shared types and operations in the contract.
- When `core.i18n.createMessageGetter` uses locale JSON files from the package's own `messages/` directory, a missing literal key triggers `I18N004`. Check all three locales and their callers. Verify computed paths, dynamic keys and interactions in the running app.
- Resolve each `REVIEW` and check the single-line reason for each `ALLOWED` finding against `.agents/skills/hai-app-create/coding.md`. Rerun root lint after fixes. When upgrading, merge `scripts/check-app.mjs` and root scripts from the matching template version. `hai init` preserves existing custom guidance.

<a id="admin-templates"></a>

#### Admin interface templates

The `admin` dashboard displays the app version and environment. Its appearance and language links open `/admin/settings` and `/admin/settings?section=language` respectively. With authentication enabled, users can check their account and sign out. The `website` contact page indicates that messaging is unavailable. In `h5` and `mobile-app`, expand a sample task, mark it complete and filter pending tasks. Reloading resets progress. When a `fullstack` user search fails, previous results are labeled and actions are disabled. Retry repeats the failed query.

In `fullstack`, Web, App and Desktop share the user and audit pages. After a successful search, users can check the match count and remove individual filters. The audit page shows seven-day statistics and a chronological reader for the current page or selected events. Detail and backup permissions still apply.

Each client stores column settings and sort order per origin, project and resource. The shared store [checks the saved sort](ui.en.md#table-sort-storage) before the first request. Reset restores newest-first order and keeps the column layout. Preferences exclude row data and selections and stay on that client.

#### Scenario: Add missing modules and configuration to a project

Create the `orders` workspace next to `storefront`. This example lets you review the files before installing dependencies.

![Project creation and dependency installation flow](../images/function-cli-create.en.svg)

```sh
# Create the Fullstack workspace with just the Web frontend. Retry with the same name if generation fails.
hai create orders --type fullstack --frontends web --defaults --no-install --no-git
cd orders
# Add AI dependencies and missing files. Check packages/orders-serv/package.json.
hai add ai --no-install
# Check declared modules and fill missing configuration and AI guidance.
hai init
```

Module YAML belongs in `packages/orders-serv/config/` and production environment files live at the project root. `add` preserves any fully commented YAML example supplied by the template. When enabling AI, initialize it in the service entry point and fill in the configuration it needs. If installation fails after creation, retry it from the generated directory. If `add` fails partway through, rerun the same command to fill in the remaining items. [Project file locations and owners](../data/cli.en.md#project-files)

In a generic project that directly declares `@h-ai/tools` or `@h-ai/tools-runner`, `hai init` installs the guide to tool definitions and persistent jobs in `.agents/skills/hai-tools/`. Both packages share a single guide. Running the command again restores missing files and preserves local edits.

<a id="scaffolding"></a>

### Generate pages, APIs and data scaffolds (`hai generate`)

The generator uses the target package's layout and dependencies to select the output. The terminal lists new files and updated entry points for review.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `hai generate [type] [name] [options]` (`hai g`) | Generate a scaffold of the selected type | Prompts for missing `type` and `name`. Default output depends on the type | Lists written files. Target, dependency or file conflicts exit nonzero | `hai generate migration add-orders -w orders-serv` |
| `hai g:page <name> [options]` | Generate a page | Requires `name`. Accepts `--workspace` | Writes the page and its server `load` | `hai g:page pricing` |
| `hai g:component <name> [options]` | Generate a Svelte component | Requires `name`. Accepts `--workspace` | Writes a component file | `hai g:component order-list` |
| `hai g:api <name> [options]` | Generate an API scaffold | Requires `name`. Accepts `--workspace` | Writes a SvelteKit route or updates the Serv contract and procedure | `hai g:api purchase-orders -w orders-serv` |
| `hai g:model <name> [options]` | Generate a Zod model | Requires `name`. Accepts `--workspace` | Writes model, create and update schemas | `hai g:model order -w orders-serv` |

<a id="cli-scaffolding-arguments"></a>

##### Generator options

| Argument | Defaults and constraints |
| --- | --- |
| `[type]` | `page`, `component`, `api`, `model`, or `migration` |
| `[name]` | Starts with a letter. Use letters and digits, with a single `-` or `_` between words, for example `order-item` |
| `-w, --workspace <name>` | A package name or path relative to the workspace root. The current compatible package takes precedence. Specify a package when several match from the root. Exclusions in `pnpm-workspace.yaml` apply |
| `-o, --output <path>` | Available on the general command. A relative path starts at the target package and the destination must remain inside the workspace. SvelteKit pages and APIs go under `src/routes`. Serv uses its fixed contract and procedure paths |
| `-f, --force` | Available on the general command. Allows replacement of target files. Serv's aggregation files still need valid markers and unchanged content at the time of writing |

| Type and host | Target requirements | Default output |
| --- | --- | --- |
| `page` (SvelteKit) | Uses the default file routes | `src/routes/<name>/+page.svelte` and `+page.server.ts` |
| `component` (Svelte or SvelteKit) | Declares the corresponding frontend dependency | `src/lib/components/<PascalCase>.svelte` |
| `api` (SvelteKit) | Uses default file routes and declares `@h-ai/kit` and `zod` | `src/routes/api/<name>/+server.ts` with example GET and POST handlers |
| `api` (Serv) | The service depends on one matching contract package. That package declares `@h-ai/api-contract` and `zod` and the entry points contain `@hai-generator` markers | `src/<name>-contract.ts` in the contract package and `src/server/procedures/<name>-procedures.ts` in the service, with updates to the aggregation files |
| `model` | Hai target package declares `zod` | `src/lib/models/<name>.ts` |
| `migration` | Hai target package declares `@h-ai/reldb` | `migrations/<Unix milliseconds>_<snake_case>.ts`, with `up` and `down` |

#### Scenario: Add a static page and a service-side order scaffold

```sh
# In storefront, generate /pricing and its load scaffold.
hai g:page pricing
# Generate OrderList.svelte for the page to import.
hai g:component order-list
```

```sh
# From the orders root, write the purchase orders contract and procedure and update their entry points.
hai g:api purchase-orders -w orders-serv
# Create a data model and migration in the same service package.
hai g:model order -w orders-serv
hai generate migration add-orders -w orders-serv
```

The page's `load` scaffold can be prerendered with the site. For form submissions, add an action to an SSR route. To apply a generated migration, initialize RelDB in the application, invoke the relevant function, and check its `HaiResult`. The CLI reports conflicts before writing. If a write fails midway, it attempts to restore the affected files and reports recovery errors.

<a id="builds"></a>

### Compile and package applications (`hai build`)

The compile target invokes the current package's `compile` script. Image and native targets read `hai.json.build` from the project root and produce separately distributable batches. [Build settings and examples](../configuration/cli.en.md#haijson)

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `hai build [options]` | Compile sources, export images or produce native installers | `--target` defaults to `compile`. Image, App and Desktop targets accept their respective options | The project defines compile output. Images can emit a JSON receipt. Native builds print installer paths. Failures exit nonzero | `hai build --target image --json` |

<a id="cli-builds-arguments"></a>

##### Build and packaging options

| Option | Default and scope |
| --- | --- |
| `--target <target>` | `compile`, `image`, `app`, or `desktop` |
| `--images <names>` | `image`. Comma-separated configured roles from `serv,web`. Defaults to all configured roles |
| `--concurrency <count>` | `image`. `1` or `2`, default `2` |
| `--json` | `image`. Runs non-interactively, emits a single-line receipt on stdout, and sends progress and errors to stderr |
| `--runtime <runtime>` | Image and containerized Android builds. `auto` tries Podman first, then Docker. Android uses a container when the option is supplied |
| `--network <network>` | Image and containerized Android builds. Passed to the engine, which supplies its own default |
| `--platform <platform>` | `app` requires `android` or `ios`. `desktop` accepts `windows`, `linux` or `macos` and defaults to the matching host platform |
| `--arch <arch>` | `desktop`. `x64` or `arm64`. Defaults to the host architecture |
| `--debug` | `app` or `desktop`. Produce a debug installer. The default is release |
| `-y, --yes` | Skip source and proxy prompts and use defaults for unsaved settings |
| Download options | Image and containerized Android builds use the options below |

<a id="download-switches"></a>

##### Download sources and proxy options

| Option | Values and effects |
| --- | --- |
| `--image-source <source>`, `--image-mirrors <mappings>` | `official`, `cn`, or `custom`. Custom mappings are comma-separated `source-registry=mirror[/path]` pairs |
| `--npm-source <source>`, `--npm-registry <url>` | `official`, `cn`, or `custom`. For a custom source, provide an HTTP(S) registry URL such as `https://npm.example.com/` |
| `--proxy-mode <mode>`, `--proxy-url <url>` | `inherit`, `system`, `custom`, or `none`. A custom HTTP(S) proxy must be reachable from the build environment |
| `--proxy-bypass <hosts>` | Comma-separated proxy exceptions |
| `--no-http-proxy` | Disable the download proxy for this run, equivalent to `--proxy-mode none` |

The CLI uses saved preferences unless command options override them. First-time interactive selections can be persisted in `hai.json`. [Download setting defaults and constraints](../configuration/cli.en.md#download-settings)

#### Scenario: Build a website for static hosting

In `storefront`, finish generating the page and install the project dependencies. This POSIX shell example sets the base path to `/storefront`. In PowerShell, use `$env:HAI_BUILD_STATIC = '1'` and `$env:PUBLIC_BASE_PATH = '/storefront'` before running the build.

```sh
# Prerender the site, including build/pricing/index.html and static assets.
HAI_BUILD_STATIC=1 PUBLIC_BASE_PATH=/storefront hai build --target compile
```

Publish the entire `build/` directory at that path and verify that `/storefront/pricing/` opens directly and reloads. If a route depends on a runtime service, the static build reports the conflict. Use an SSR build or adapt the route.

#### Scenario: Obtain an image batch or native installers

Install dependencies in the `orders` root and keep its generated image settings. The build uses `/orders` as the Web base path. To match the data example, set `package.json.version` in the project root to `1.2.3`.

```sh
# Create a directory for receipts under the generated project's ignore rules. Then build serv and web.
mkdir -p .hai
PUBLIC_BASE_PATH=/orders hai build --target image --json > .hai/build-receipt.json
```

Use the receipt's `artifactDir` to select this batch. Check the archives, source identity and SHA-256 against `manifest.json`. When a build fails, the CLI attempts to clean up outputs from that attempt and previous successful batches remain available. [Build receipt and manifest](../data/cli.en.md#example-data)

Run the native examples from the root of a project created with `app` and `desktop` enabled. The Android example needs a local container engine. The desktop example needs a Windows x64 host with the required Tauri tools.

```sh
# Produce a debug Android APK.
hai build --target app --platform android --runtime auto --debug
# From a Windows x64 host, build an NSIS installer.
hai build --target desktop --platform windows --arch x64
```

The printed installer paths identify the current batch. For iOS, use Xcode on macOS and configure signing for the target. [Native build prerequisites](../getting-started/build.en.md#native-builds)

<a id="deployments"></a>

### Review the plan and deliver an application (`hai deploy`)

Use the same `appDir` to select dependencies and configuration and keep the artifact directory and environment consistent between planning and delivery. A container project can be deployed over SSH or prepared as an offline delivery directory on the build host.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `hai deploy [appDir] [options]` | Plan, package or deploy | `appDir` defaults to the current directory. For workspaces, pass the service package. Set the environment through `--env` or its prompt | Plans print JSON. Offline packaging prints the bundle path and instructions. Direct deployment reports the result and deployment ID. Failures exit nonzero | `hai deploy packages/orders-serv --env test --plan` |

<a id="cli-deployments-arguments"></a>

##### Deployment options

| Option | Default and scope |
| --- | --- |
| `[appDir]` | Relative to `--cwd`. For single-package projects, use the current directory. For API and Fullstack, pass the actual service package |
| `--env <environment>`, `--env-dir <path>` | Select an existing `.env.<environment>`. A non-interactive run requires `--env`. Use `--env-dir` to override the default environment directory |
| `--plan`, `--inspect-remote` | `--plan` produces a read-only plan. With `--inspect-remote` it uses the existing SSH configuration to read the remote release baseline |
| `--artifact-dir <path>`, `--build` | Select an existing artifact directory or build and use that run's receipt. The options are mutually exclusive. If both are omitted, the CLI reads `latest` in the default image artifact directory |
| `--services <names>` | For Docker SSH, a comma-separated set of roles such as `serv`, `web`, or configured middleware services. A partial rollout requires an existing full-release baseline |
| `--skip-middleware` | Skip middleware configuration and provisioning. Updates to app images alone reuse the current connections |
| `--bundle-only`, `--output <path>` | Docker SSH `--bundle-only` creates an offline bundle. Use `--output` for an archive name ending in `.tar` or `.tar.gz`, relative to `--cwd`. The default archive is `.tar.gz` |
| `-y, --yes` | Use configured targets and connections without prompts. Required for non-interactive delivery. `--plan` can run without it |
| `--runtime <runtime>` | Local build and packaging engine. `auto`, `podman`, or `docker`. The deployment configuration selects the remote engine |
| `--concurrency`, `--network`, `--npm-source`, `--npm-registry` | Requires `--build` and passes the options to the build stage |
| `--image-source`, `--image-mirrors` and proxy options | Docker SSH uses the [download options](#download-switches) for image builds and middleware downloads. Plan mode reads the saved settings and existing artifacts |

Combining `--plan` with `--build`, `--bundle-only`, `--output` or temporary download overrides results in an error. The `vercel` target uses a platform build output that has already been prepared. SvelteKit projects need the matching adapter. Select `docker-ssh` for partial SSH deployments, on-demand image builds or offline bundles. [Deployment targets and environment settings](../configuration/deploy.en.md)

#### Scenario: Package a specific image batch for offline delivery

Run this from the `orders` root. Install dependencies to generate the pnpm lockfile, prepare the test environment and middleware connections, and complete the full image build. [Test deployment configuration](../configuration/cli.en.md#deploy-environment-example)

```sh
# Read the exact directory from the successful build's .hai/build-receipt.json.
artifact_dir=$(node -p "require('./.hai/build-receipt.json').artifactDir")
# Check the service, test environment, configuration and artifact version in the JSON plan.
hai deploy packages/orders-serv --env test --plan --artifact-dir "$artifact_dir"
# Create a local delivery directory and archive for manual delivery.
hai deploy packages/orders-serv --env test --yes --bundle-only --artifact-dir "$artifact_dir" --output .hai/orders-test.tar
```

Check `serviceDir`, `artifact.buildId` and `selected` in the plan. Use the printed archive path and deliver it together with the scripts in its directory. To deploy directly over SSH, configure the SSH connection and omit `--bundle-only` and `--output`. [Offline bundles and remote records](../data/cli.en.md#deployment-records)

<a id="delivery-flow"></a>

A Docker SSH plan and deployment can use the same build receipt. Both delivery paths below start from the validated artifacts.

```text
artifactDir from the build receipt
    ↓
--plan  validates artifacts and selected services
    ├─ --bundle-only  writes the archive and scripts
    └─ SSH  deploys to the target and records deploymentId and result
```

#### Scenario: Update only the Web container in an existing deployment

Start with a successful full release of the same project. Keep the environment and base path consistent with the existing deployment. Configure SSH for that environment and run from the `orders` root.

```sh
# Build only Web and retain the existing /orders base path.
PUBLIC_BASE_PATH=/orders hai build --target image --images web --json > .hai/web-receipt.json
web_artifact_dir=$(node -p "require('./.hai/web-receipt.json').artifactDir")
# Read the remote baseline and inspect the selected Web container.
hai deploy packages/orders-serv --env prod --plan --inspect-remote --services web --artifact-dir "$web_artifact_dir"
# After checking the baseline and selection, deploy the Web update.
hai deploy packages/orders-serv --env prod --yes --services web --artifact-dir "$web_artifact_dir"
```

When `baseline.state` is `verified`, `baseline.release` identifies the release inspected. For `missing` or `unavailable`, check the full release and SSH connection details before proceeding. If an execution is interrupted, use the printed deployment ID and result path to establish the remote outcome before taking further action. [Delivery steps, health checks and recovery](../operations/deployment.en.md)

<a id="diagnostics"></a>

### Inspect commands and preflight an upgrade (`hai --help`, `hai --version`, `hai upgrade`)

Use help to check the options in your installed CLI. Before upgrading, compare workspace dependencies to the target release and check the status of template Skills.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `hai [command] --help` | Show command usage | Omit the command for global help. `-h` is equivalent | Displays commands and options | `hai deploy --help` |
| `hai --version` | Show the CLI version on PATH | `-V` is equivalent | Displays version and runtime details | `hai --version` |
| `hai upgrade <version> [options]` | Check release availability and project differences | Requires an exact version. Use `--cwd` to select the project. Reads an HTTPS npm registry | Prints a JSON report. An incomplete release exits with `1`. Dependency differences are reported as fields | `hai upgrade "$target_version"` |

<a id="cli-diagnostics-arguments"></a>
<a id="command-options"></a>

##### Global options and exit status

| Option or result | Meaning |
| --- | --- |
| `-C, --cwd <path>` | Select the working project directory. Defaults to the current directory |
| `-v, --verbose` | Enable detailed output where supported |
| `<version>` | Use an exact registry version, optionally with a prerelease suffix. Tags and ranges are rejected |
| Nonzero exit status | Read the terminal diagnostic. Automation should check the status before using a receipt, plan or report |

#### Scenario: Identify the CLI version and check the target release

From the project root, use the exact version returned by the registry or supply an exact version selected by your team.

```sh
# Check the installed CLI version and its deploy options.
hai --version
hai deploy --help
# Get the published version behind latest and save the preflight report.
target_version=$(pnpm view @h-ai/cli@latest version)
mkdir -p .hai
hai upgrade "$target_version" > .hai/upgrade-report.json
```

Check `releaseComplete` and `releases` first, then act on the dependency, Skill and customization details in `drift`, `skills` and `customizations`. `modified: false` records that this was a project inspection. Apply configuration migrations and dependency changes separately after reviewing the report. [Upgrade report fields](../data/cli.en.md#upgrade-report) · [Upgrade workflow](../getting-started/build.en.md#upgrade)
