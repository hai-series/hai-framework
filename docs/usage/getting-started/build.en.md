# Verify, deploy, and upgrade

[Tutorial contents](tutorial.en.md) · [Previous chapter](acp-tools.en.md)

Use the same `order-console` project. Check order creation and auditor access first, then build images for a test environment. Record both the application version and the build ID so you can find the exact artifacts later.

<a id="browser-startup"></a>
<a id="浏览器启动检测"></a>

## Test in the browser and compile

Stop the development process and run these commands from the project root. The generated browser tests require Google Chrome. They cover the template. Use your own order tests or repeat the checks in the table.

```sh
# Type-check the contract and lint the application.
pnpm typecheck
pnpm lint

# Compile the contract, service, and frontend.
pnpm build

# Run template tests and browser regression checks.
pnpm test
pnpm test:e2e
```

| Scenario | Expected result |
| --- | --- |
| An operator creates an order and refreshes | The amount and ID remain unchanged |
| An auditor reads and tries to create an order | Reading succeeds. Creation returns an application-level 403 |
| A browser below the template’s minimum opens the same app version | The standalone upgrade page shows the detected version, the stable release date when known, minimum versions, official update links, and advice for managed devices |

<a id="verify-artifact"></a>
<a id="统一命名"></a>
<a id="在自动化中使用本次结果"></a>

## Build images for the test environment

Prepare Docker or Podman and the configuration for the target environment. An image build can produce `serv` and `web` together. Give each automation run its own result file when builds overlap.

```sh
# Invoke the CLI directly. On success stdout contains this build’s result.
pnpm exec hai build --target image --json > build-result.json

# Save the manifest and archive paths with the release record.
# Replace the path with your own. Inspect the test plan without writing to the target.
pnpm exec hai deploy packages/order-console-serv --env test --artifact-dir /path/to/this-build --plan
```

`build-result.json` includes the batch directory in `artifactDir` and the manifest file in `manifestPath`. Check image roles, version, platform, and SHA-256 before passing the directory to `pnpm exec hai deploy`. A first deployment needs all its services. Check health, sign-in, existing orders, and new orders before deploying to production. Before rollback, confirm that the previous app can read the current database. [Deployment and rollback guide](../operations/deployment.en.md) · [Build and deployment configuration](../configuration/delivery.md)

<a id="upgrade"></a>

## Upgrade the same app

Keep the current lockfile and configuration on an upgrade branch. Preflight a published target release and read the report for differences across packages, configuration, and Skills.

```sh
# Set the variable to the exact version you reviewed. This command inspects the project.
target_version=$(pnpm view @h-ai/cli@latest version)
pnpm exec hai upgrade "$target_version"
```

Check `releaseComplete`, `releases`, and your customizations in the report. Apply one verification plan to dependency and configuration changes. Migrate a copy of the data and verify sign-in, existing orders, and audit logs. Keep the previous image and pre-release backup for recovery where the rollback plan permits it. [CLI preflight reference](../function/cli.en.md)

<a id="native-builds"></a>
<a id="原生和离线条件"></a>

## Native builds and offline prerequisites

This tutorial generates a web frontend. For an app or desktop host, select the corresponding frontend when scaffolding a project and reuse the shared orders page. To add a host to an existing project, refer to the matching template version. Android requires the SDK and JDK or a container. iOS requires macOS and Xcode. Desktop needs the target’s Tauri toolchain.

```sh
# In a project with the relevant host enabled, build a debug package and install it on a device.
pnpm build --target app --platform android --runtime auto --debug
# Build a Linux x64 desktop package on a Linux host.
pnpm build --target desktop --platform linux --arch x64
```

<a id="原生应用名称"></a>

### Native app name

Full-stack native hosts get their display name from the service package’s `config/_core.yml`. Override it with `HAI_CORE_NAME`. The project identity and version come from its `package.json`. For existing native projects, also update the Android or iOS display name.

<a id="desktop-updates"></a>

### Desktop updates

Linux x64 AppImage and Windows x64 NSIS support optional updates. Prepare a protected signing key and an HTTPS update manifest. Verify the prompt, signature, installation, and the version after restart on an isolated device. [Desktop update configuration](../configuration/experience.md)
