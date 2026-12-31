# @h-ai/cli Configuration

[简体中文](cli.md) · [English](cli.en.md) · [日本語](cli.ja.md) · [README](../../../packages/cli/README.en.md)

[Quick start](../function/cli.en.md#quick-start) · [API reference](../function/cli.en.md#api-reference) · [Data structures](../data/cli.en.md) · [Settings and owners](#configuration-fields)

Generated services configure `tracing` and `telemetry` in `config/_core.yml`. W3C propagation is automatic. Trace export is off by default. [Distributed tracing](../operations/tracing.en.md)

<a id="configuration-entry"></a>

## Configuration sources

Take the project created by `hai create orders --type fullstack --frontends web --defaults`. Here, “project root” means `orders/`, where the two JSON files sit side by side.

```text
orders/
├── package.json                         App name, version, and scripts
├── hai.json                             Build and deployment settings
├── .env.test                            Shared test settings
├── .env.test.local                      Local test overrides you add
└── packages/orders-serv/config/_serv.yml  API runtime settings
```

| What do I want to do? | Where do I make the change? |
| --- | --- |
| Put version `1.2.3` in the archive name | Set `"version"` in [`orders/package.json`](#package-json) |
| Choose the Dockerfile for the Web image | In [`orders/hai.json`](#haijson), find the entry named `web` in `build.images` and change its `dockerfile` |
| Expose only the test environment on port `18080` | Set the port in [`orders/.env.test.local`](#deploy-environment-example) |
| Use `/orders` as the URL prefix for this Web build | Set `PUBLIC_BASE_PATH=/orders` [when running the build](#image-build-example) |

By default, `hai build` runs `scripts.compile` in the current directory's `package.json`. To build an image, mobile app, or desktop installer, the CLI walks up to the nearest `hai.json` and uses that directory as the project root. `hai deploy packages/orders-serv` checks the service package's dependencies in `pnpm-lock.yaml` and its runtime settings, then reads `deploy` from the root `hai.json`.

| Generated project | Runtime configuration | Default environment file location |
| --- | --- | --- |
| Single-package app | `config/` at the root | Project root |
| API workspace | `apps/<name>-serv/config/` | `apps/<name>-serv/` |
| Fullstack workspace | `packages/<name>-serv/config/` | Project root |

Deployment uses the target package's directory when it contains `.env` and the lockfile root otherwise. `--env-dir` overrides it, relative to `--cwd`. `--env test` requires `.env.test` in the selected directory. `development` and `production` resolve to `dev` and `prod`. `local` and `example` are reserved.

Each host and module reads its own runtime configuration. In generated projects, precedence runs from process variables to `.env.<mode>.local`, `.env.local`, `.env.<mode>`, `.env`, and finally the base values in YAML or `hai.json`. Keep private values in `.env.<mode>.local` or supply them through the target environment's secret configuration. The next command or application start reloads the files. [Environment files and configuration merging](runtime.en.md#sources)

SvelteKit projects with caching use Core to select the rate limit store. The `HAI_E2E` and `HAI_E2E_MOCK` entries in `.env.example` are comments. Set either flag to `1` only in isolated tests to allow local backends and in-memory rate limiting. Unset both flags before deployment. Kit login cookies use `Secure` whenever either `NODE_ENV` or `HAI_CORE_ENV` is `production`.

<a id="configuration-fields"></a>

## Configuration reference

<a id="package-json"></a>

### package.json for the app name and version

`package.json` is the project file the package manager uses. `hai create` writes it for you. Below is an excerpt from `orders/package.json`. To set the app version, edit the generated value `0.1.0` to `1.2.3` in that file and keep the other entries.

```json
{
  "name": "orders",
  "version": "1.2.3",
  "packageManager": "pnpm@12.31.0"
}
```

| Field in `package.json` | What it does here |
| --- | --- |
| `name` | The project name. Builds and deployment need a valid name. A scoped name such as `@shop/orders` also becomes `orders`. The image name contains `hai-orders-web` and the build directory starts with `build-orders-image-…` |
| `version` | The app version, required for image and native builds. Use a semantic version up to 80 characters, such as `1.2.3` or `1.2.3-beta.1`. The resulting Web archive is `web-1.2.3.tar` |
| `packageManager` | The tool for installing dependencies and running scripts. `pnpm@12.31.0` names pnpm and its tool version `12.31.0`. Single-package apps can also use `npm` or `yarn` |

For example, `hai build` in `orders/` uses pnpm to run the `scripts.compile` entry in this file. The CLI looks for `pnpm-lock.yaml`, `yarn.lock`, then `package-lock.json` in the directory where it runs the script before consulting `packageManager`. If it finds none of those, `pnpm-workspace.yaml` indicates pnpm. The compile command also falls back to pnpm when nothing identifies a package manager.

<a id="haijson"></a>
<a id="project-identity-and-haijson"></a>

### hai.json for what to build and where to deploy

All fields in this table go in `orders/hai.json`. For example, `build.images[].dockerfile` means open `build`, find the image you want in the `images` list, and edit `dockerfile` in that entry. See the [complete image settings example](#image-build-example).

| Path | Type, default and scope | Purpose |
| --- | --- | --- |
| `build.images` | Required for image builds. One or two entries | Lists the images to build, such as one for the API and one for Web |
| `build.images[].name` | Required. `serv` or `web`, at most one of each | `serv` is the standalone API. `web` is a static or server-rendered site |
| `build.images[].dockerfile` | Required. Existing file on the build host. Relative paths start at the project root | Image definition for this role |
| `build.images[].context` | Directory path, default `.`. An explicit context outside the project is accepted | Files the engine can read. Use a directory controlled by the builder and an ignore file to limit the inputs |
| `build.images[].containerPort` | Optional integer from `1` to `65535` | Internal listening port. Set the public port through `deploy.provider.expose` |
| `build.app` | Required by `--target app`. A nonempty array of relative paths to existing Capacitor projects within the project | Selects Android or iOS projects. A standalone mobile app can use `["."]` |
| `build.desktop` | Required by `--target desktop`. A nonempty array of relative paths to existing Tauri projects within the project | Selects desktop projects |
| `deploy` | Required for deployment. The `@h-ai/deploy` `DeployConfigSchema` validates this object | Selects the target platform, host, public endpoint and dependent services. Supply connections and credentials for each environment |

[Deployment provider settings and platform constraints](deploy.en.md#provider)

<a id="download-settings"></a>

### Download sources and proxies

These settings apply to image builds, containerized Android builds, and preparation of middleware images for Docker SSH. Explicit command options override the settings for one run. First-time interactive selection can save unspecified preferences in `hai.json`. With `--yes`, image-build `--json`, or a non-interactive terminal, the CLI uses the saved values and defaults below.

| Path | Type, default and scope | Purpose |
| --- | --- | --- |
| `build.sources.image.type` | `official` (default), `cn`, or `custom` | `official` uses the original image reference. `cn` uses preset mirrors for Docker Hub and GHCR |
| `build.sources.image.registries` | Required with `custom`. Nonempty mapping from source registry hosts to mirrors | Each target uses HTTPS and may include a path prefix, such as `mirror.example.com/docker.io`. Map each source registry in use |
| `build.sources.npm.type` | `official` (default), `cn`, or `custom` | Uses `https://registry.npmjs.org` by default and `https://registry.npmmirror.com` for `cn` |
| `build.sources.npm.registry` | Required with `custom`. HTTP(S) registry URL, optionally with a registry path | Use an address without credentials, query or fragment |
| `build.proxy.mode` | `inherit` (default), `system`, `custom`, or `none` | Inherit process variables, read static Windows/macOS settings, use a configured proxy, or disable proxying. `system` reports an error for PAC or an unsupported platform |
| `build.proxy.url` | Required with `custom`. HTTP(S) proxy address | Use a host and port reachable from the build environment, without credentials, path, query or fragment. Enclose IPv6 addresses in brackets |
| `build.proxy.bypass` | Optional comma-separated string | Overrides inherited exceptions. `none` clears the exceptions |

`inherit` reads `HTTP_PROXY`, `HTTPS_PROXY`, `NO_PROXY` and their lowercase versions, with uppercase taking precedence. HTTPS falls back to the HTTP proxy when unspecified. Configure image-pull proxies for the Docker or Podman engine itself. [Command-line overrides](../function/cli.en.md#download-switches)

<a id="build-environment"></a>

### Command environment

| Variable | Default and scope | Purpose |
| --- | --- | --- |
| `HAI_CORE_DEFAULTLOCALE`, `LC_ALL`, `LC_MESSAGES`, `LANG` | The CLI uses the first nonblank value. `zh`, `ja` and `en` map to the available languages. `C` and `POSIX` map to English | Selects terminal messages. The generated application uses its own language setting |
| `HAI_BUILD_STATIC` | Omitted or `0` uses normal compilation. `1` applies to `compile` in the website template | Enables prerendering to `build/` |
| `PUBLIC_BASE_PATH` | The empty value means the site root. A nonempty value is an absolute path within the site, such as `/orders`. Used with `compile` or `image` on a project with a Web role | Prefixes Web URLs. Partial builds use the existing deployment's value. Trailing slashes, queries, fragments, and `.` or `..` segments result in an error |
| `HAI_CORE_NAME`, `HAI_CORE_ENV` | Native display name and mode are resolved from Core settings and environment files. Process variables can override them | Select the native display name and environment. Artifact filenames derive from project identity |
| `HAI_ANDROID_KEYSTORE`, `HAI_ANDROID_STORE_PASSWORD`, `HAI_ANDROID_KEY_ALIAS`, `HAI_ANDROID_KEY_PASSWORD` | Required for signing a containerized Android release. Supply them in the build process environment | Select the signing file and alias and supply passwords. Debug builds use debug signing |
| `CARGO_TARGET_DIR` | Optional. Desktop builds default to the native project’s `src-tauri/target` | Sets the Rust build output directory. Relative paths start at `src-tauri/` |
| `npm_config_registry` | Read by `hai upgrade`. Default `https://registry.npmjs.org/` | Selects an HTTPS registry, optionally with a path. Use an address without credentials. `build.sources.npm` separately controls build downloads |

Standalone `hai build` reads the public Web compile and image flags from the command environment. Browser runtime configuration may also expose `PUBLIC_*` and `VITE_*` values. Keep application credentials in private server configuration. [Native names and signing prerequisites](../getting-started/build.en.md#native-builds)

<a id="configuration-examples"></a>

## Example configurations

<a id="image-build-example"></a>

### Configure images for orders

A Fullstack project with Web enabled has a `hai.json` file at its root. Merge the image build section below into that file and keep its other settings, including `deploy`. Both paths must refer to actual Dockerfiles in the project.

```json
{
  "build": {
    "images": [
      { "name": "serv", "context": ".", "dockerfile": "images/serv.Dockerfile", "containerPort": 3000 },
      { "name": "web", "context": ".", "dockerfile": "images/web.Dockerfile", "containerPort": 8080 }
    ]
  }
}
```

Save the file and run the following from `orders/` in a POSIX shell. It adds the URL prefix `/orders` to this Web build. After deployment, open `/orders/` for the home page.

```sh
PUBLIC_BASE_PATH=/orders hai build --target image --json
```

The command prints JSON. Look for `serv` and `web` in `manifest.images` with ports `3000` and `8080`, and check that `manifest.webBasePath` is `/orders`. [Image manifest and output paths](../data/cli.en.md#example-data)

<a id="native-build-example"></a>

### Declare mobile and desktop projects

If you selected `app` and `desktop` when creating `orders`, set these two fields under the same `hai.json.build` object. The paths must point to existing native projects.

```json
{
  "app": ["apps/orders-app"],
  "desktop": ["apps/orders-desktop"]
}
```

For Android, start with `hai build --target app --platform android --runtime auto --debug` to verify debug packaging. On a host matching the desktop target, run `hai build --target desktop` and check the printed installer paths. [Native artifact directories](../data/cli.en.md#native-artifacts)

<a id="registry-example"></a>

### Use a company npm registry for container builds

Keep `build.images` from the previous example. Merge the following `sources` and `proxy` values into `build` and substitute the registry reachable from your build host.

```json
{
  "sources": {
    "npm": { "type": "custom", "registry": "https://npm.example.com/" }
  },
  "proxy": { "mode": "none" }
}
```

The next image build downloads from this registry without a proxy. To use the official registry for one run, use `hai build --target image --yes --npm-source official`. A later build without that option uses the saved setting again. For a nondefault registry, make sure custom Dockerfiles declare and consume `HAI_NPM_REGISTRY`.

<a id="deploy-environment-example"></a>

### Select delivery settings for test

Suppose Web listens on port `8080` inside the container and you also want the test server to expose `8080` by default. In `orders/hai.json`, find the top-level `"deploy"` entry and set `"expose": { "hostPort": 8080 }` inside its `"provider"`. The example below is the full value of `"deploy"` for preparing an offline bundle.

```json schema=@h-ai/deploy:DeployConfigSchema
{
  "provider": {
    "type": "docker-ssh",
    "remote": { "runtime": "auto" },
    "expose": { "hostPort": 8080 }
  }
}
```

If the test server already uses port `8080`, set `18080` in `orders/.env.test.local`. Keep the generated `.env.test` beside it so that the CLI can select `test`.

```dotenv
HAI_DEPLOY_PROVIDER_EXPOSE_HOSTPORT=18080
```

After building the images, run this from `orders/` to use the latest successful build. The plan should show `18080` in `target.hostPort`. The Web container still listens on `8080`. To try `28080` for a single plan, prefix the command with `HAI_DEPLOY_PROVIDER_EXPOSE_HOSTPORT=28080`.

```sh
hai deploy packages/orders-serv --env test --plan
```

For an actual SSH connection, put `HAI_DEPLOY_PROVIDER_SSH_HOST`, `HAI_DEPLOY_PROVIDER_SSH_USERNAME`, and the relevant authentication settings in the private environment file. When the interactive wizard saves the entire `HAI_DEPLOY_PROVIDER` value, it clears older individual overrides for that section in the same file. [Offline delivery example](../function/cli.en.md#deployments)
