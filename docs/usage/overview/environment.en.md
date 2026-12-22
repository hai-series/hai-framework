# Environment requirements

You need the development tools and a browser to run a Hai application locally. Set up the platform toolchains when you need browser automation, container builds, or native installers.

<a id="set-up-your-environment"></a>
<a id="development-tools"></a>

## Run development commands

Install Git, Node, and pnpm, and make sure your npm registry is reachable. The current repository and Fullstack template accept Node `^22.23.4 || ^24.22.1 || ^26.12.1`. Use your project's `engines` and `packageManager` as the source for required versions. Use `pnpm.cmd` in PowerShell.

```sh
# Compare these versions with engines and packageManager.
node --version
pnpm --version
git --version

# Check the published CLI version before selecting a fixed version.
pnpm view @h-ai/cli@latest version
```

After creating a project, run `pnpm exec hai --version` from its root directory to check the CLI version it uses. [Quickstart](../getting-started/README.en.md)

<a id="browser-tests"></a>

## Run browser tests

Prepare browsers and dependencies according to the project's Playwright configuration. Tests that start a database, cache, or LDAP fixture need isolated ports and data.

```sh
# Run from the project root after installing dependencies if Playwright uses Chromium.
pnpm exec playwright install chromium
# The template's script starts the app and runs the configured scenarios.
pnpm run test:e2e
```

<a id="container-deployment"></a>

## Build and deploy containers

The build host needs a running Docker or Podman engine. Use Linux containers on Windows. The Linux target needs Compose support for `--pull never`, access to the deployment directory and ports, file locking, and the required system tools. Offline targets load images from the archive and use the runtime dependencies in those images. [Server and offline requirements](../configuration/delivery.en.md#offline)

<a id="native-tools"></a>

## Build native installers

Android needs an SDK, JDK, and signing configuration. iOS needs macOS, Xcode, and signing. Desktop packages need Rust, Tauri tooling, and system dependencies for the target OS. The `cap:sync` command copies updated web assets into the native project. Install a built package to verify device permissions, push notifications, and secure storage. [Native delivery reference](../configuration/delivery.en.md)
