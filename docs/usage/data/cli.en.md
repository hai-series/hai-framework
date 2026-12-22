# @h-ai/cli Data Structures

[简体中文](cli.md) · [English](cli.en.md) · [日本語](cli.ja.md) · [README](../../../packages/cli/README.en.md)

[Quick start](../function/cli.en.md#quick-start) · [API reference](../function/cli.en.md#api-reference) · [Configuration](../configuration/cli.en.md)

Just built `orders` and need the files to hand off? Start with the directory printed by the CLI. This page walks through an image build and shows how to select those same files for deployment. The CLI writes build files to disk and prints plans and preflight reports. App modules store orders and other business data. The CLI owns zero database tables and zero types of cache keys.

<a id="files"></a>

## Files and artifacts

### Find the files from the last build

First [configure two images for the example project](../configuration/cli.en.md#image-build-example). Run the following from `orders/` in a POSIX shell. The `>` saves the JSON normally printed to the terminal to a file you choose, here `.hai/build-receipt.json`.

```sh
mkdir -p .hai
PUBLIC_BASE_PATH=/orders hai build --target image --json > .hai/build-receipt.json
```

A successful build produces the layout below. `build-orders-image-…/` is a folder for one build, called a batch. The two `.tar` archives are the images you can take to another machine. Their `manifest.json` lists the version, filenames, and hashes for checking that the copies are intact.

```text
orders/.hai/
├── build-receipt.json
└── build/docker/
    ├── latest
    └── build-orders-image-20261130-101300-a17f4d-1.2.3/
        ├── manifest.json
        ├── serv-1.2.3.tar
        └── web-1.2.3.tar
```

After the build succeeds, get its exact directory from `artifactDir` in the receipt and open the manifest.

```sh
batch_dir=$(node -p "require('./.hai/build-receipt.json').artifactDir")
cat "$batch_dir/manifest.json"
```

`latest` is a text file containing the folder name in the tree. It points to a new directory after another successful build. Use the `batch_dir` read from your receipt to deploy the images you checked. This distinguishes two builds of the same `1.2.3` app version.

### Which command writes each file

| Path or record | Writer | Reader and retention |
| --- | --- | --- |
| Project source, `package.json` and `pnpm-workspace.yaml` where applicable | `create` generates them. `add` updates dependencies and catalog entries. `generate` writes application scaffolds | Typically versioned with the project. The selected package manager maintains the lockfile |
| `hai.json`, `config/_<module>.yml` and `.env*` | `create` provides templates. `add` and `init` fill missing files. The deployment wizard can save settings for the selected environment | The application and deployment tools read their respective files. Public examples and private overrides are stored separately |
| `AGENTS.md`, `.agents/skills/` and bridge files | `create`, `add` and `init` | Developer tools read them from the project root. Adding modules or initializing a project preserves existing custom files |
| `<context>/images/dependencies/` | Image builds copy dependency inputs here | Dockerfiles use the copies to install dependencies before adding sources. The build host manages this directory |
| `.hai/build/docker/<batch>/` | Image target | Holds `manifest.json` and image tar files. Deployment reads the selected directory and checks archive digests |
| `.hai/build/app/<platform>/<variant>/<batch>/`, `.hai/build/desktop/<platform>/<variant>/<batch>/` | Native packaging targets | Holds the installers and manifest for the platform and variant |
| `latest` in an image or native batch's parent directory | The CLI writes it after successfully publishing the batch | Contains one relative batch directory name. Successful batches can be selected and retained by directory |
| Deployment plan and upgrade preflight report | `hai deploy --plan` or `hai upgrade` writes to stdout | The caller may redirect output to a file. Delivery execution creates its own records |

<a id="project-files"></a>

### Project file locations and owners

To see what `hai add ai --no-install` changes, run it from `orders/`. Look for the `@h-ai/ai` dependency in `packages/orders-serv/package.json`, settings in `packages/orders-serv/config/_ai.yml`, and the AI guidance in the root `.agents/skills/`. `hai add deploy` places the deployment tool dependency and the `deploy` section of `hai.json` in the root. The API template puts its service in `apps/<name>-serv/` and keeps that service's YAML and environment files there. [Find settings by project type](../configuration/cli.en.md#configuration-entry)

<a id="example-data"></a>

## Image batches, manifests and receipts

Suppose all of `orders` is already deployed and you only need to rebuild Web. Run `PUBLIC_BASE_PATH=/orders hai build --target image --images web --json`. The new directory contains `web-1.2.3.tar` and `manifest.json`. Read `images` to see what shipped in this build, and check `primaryService` and `hasWeb` for the project's usual services. The table explains what those and the other manifest fields mean.

| Manifest field | Type and values | What to check |
| --- | --- | --- |
| `version` | Numeric constant `5` | Image manifest format |
| `appVersion`, `buildId` | Strings | Version from the root project manifest and identifier for this build |
| `source.commit` | Git commit SHA or `unknown` | Source revision discovered for the project at build time |
| `source.dirty` | `true`, `false` or `null` | Whether the project or build inputs had uncommitted changes. `null` means the state could not be verified |
| `primaryService` | `serv` or `web` | Main role in the project. Uses `serv` when the project defines it |
| `partial` | Boolean | Whether the build includes only a subset of the project's image roles |
| `hasWeb`, `webBasePath` | Boolean and string | Overall Web topology and base path. The empty path means the domain root |
| `servContainerPort`, `webContainerPort` | Optional integers from `1` to `65535` | Internal ports declared by the project, retained in partial builds |
| `images` | One or two entries, each with a distinct role | Exported images. Each entry has `name`, a relative `file`, an `imageRef` for the batch, and a 64-digit hexadecimal `sha256`. The CLI also records the actual `platform`, such as `linux/amd64`, and `containerPort` when configured |

Each batch is stored at `.hai/build/docker/build-<project>-image-<buildId>/`. Its `buildId` combines the build host's local time in `YYYYMMDD-HHmmss` format, six random hexadecimal characters, and the app version. If the build or the `latest` update fails, the CLI attempts to clean up the current output. Earlier successful batches stay available.

This is a partial manifest for `orders` version `1.2.3`. The commit and digest are documentation sample values. Deployment checks the SHA-256 of the actual archive.

```json schema=@h-ai/deploy:DeploymentArtifactSchema
{
  "version": 5,
  "primaryService": "serv",
  "appVersion": "1.2.3",
  "buildId": "20261130-101530-4c92ae-1.2.3",
  "source": {
    "commit": "0123456789abcdef0123456789abcdef01234567",
    "dirty": false
  },
  "partial": true,
  "hasWeb": true,
  "webBasePath": "/orders",
  "servContainerPort": 3000,
  "webContainerPort": 8080,
  "images": [
    {
      "name": "web",
      "file": "web-1.2.3.tar",
      "imageRef": "localhost/hai-orders-web:20261130-101530-4c92ae-1.2.3",
      "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
      "platform": "linux/amd64",
      "containerPort": 8080
    }
  ]
}
```

Read `appVersion: "1.2.3"` as the version from `orders/package.json` and `version: 5` as the manifest format version. `partial: true` and the single `web` entry under `images` tell you that the batch only carries Web. It can update Web on a server with a successful full deployment. `source.dirty: false` means the build detected no uncommitted changes.

The build receipt saved earlier has its own format, `schemaVersion: 1`. This excerpt shows the absolute paths for the Web-only build. The full receipt also includes the `manifest` above.

```json
{
  "schemaVersion": 1,
  "artifactDir": "/workspace/orders/.hai/build/docker/build-orders-image-20261130-101530-4c92ae-1.2.3",
  "manifestPath": "/workspace/orders/.hai/build/docker/build-orders-image-20261130-101530-4c92ae-1.2.3/manifest.json"
}
```

Automation can record `artifactDir` to select the batch. TypeScript SDK consumers can verify the receipt, saved manifest and tar digests against the trusted project path and expected roles before delivery. [Programmatic artifact verification](../function/deploy.en.md#programmatic-release-verification)

<a id="native-artifacts"></a>

## Native installer manifests

To send the `orders` desktop app to someone on Windows, use a Windows x64 host with the [Tauri project and build tools ready](../configuration/cli.en.md#native-build-example). Run this in `orders/`.

```sh
hai build --target desktop --platform windows --arch x64
```

The path printed in the terminal points to the installer to share. You can also find the batch under `.hai/build/desktop/windows/release/` and open its `manifest.json` to read `files`. The `file` below is relative to the batch. The installer itself is named `orders-windows-x64-release-1.2.3-setup.exe`.

Native artifacts are grouped by target, platform and `debug` or `release` variant. In `manifest.json`, `kind` is `app` or `desktop`, `platform` identifies the target, and Desktop includes `arch`. `buildId`, `appVersion` and `commit` identify the build. `files[].file` is relative to the batch directory. Installer files include `sha256`. A macOS `.app` directory lists its relative path.

This Windows installer excerpt uses sample paths and a sample digest.

```json
{
  "kind": "desktop",
  "platform": "windows",
  "arch": "x64",
  "variant": "release",
  "files": [
    {
      "file": "apps/orders-desktop/nsis/orders-windows-x64-release-1.2.3-setup.exe",
      "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
    }
  ]
}
```

<a id="deployment-records"></a>

## Deployment plans and delivery records

To check the images and public port before deploying, run this in `orders/`. Use the receipt for the two-image build above and prepare the [test environment settings](../configuration/cli.en.md#deploy-environment-example) first. `--plan` prints the plan without deploying.

```sh
batch_dir=$(node -p "require('./.hai/build-receipt.json').artifactDir")
hai deploy packages/orders-serv --env test --plan --artifact-dir "$batch_dir"
```

Check that `environment` is `test`, `artifact.directory` points to the batch you inspected, and `target.hostPort` is the port you want to expose. If you set the test port to `18080`, the plan should show `18080`. Check that `serviceDir` points to `orders/packages/orders-serv`.

In `hai deploy --plan` output, `root` identifies the project root and `serviceDir` is the scanned app package. `environment` selects the environment. `configuration.files` and `configuration.environmentKeys` list files and variable names. Container plans also show artifacts, targets, selected and retained services, and the release baseline. This excerpt shows a partial Web deployment.

For a production Web-only update, choose the Web-only batch from the previous example and add `--services web --plan --inspect-remote`. Suppose the target already has a full deployment and will keep the API and database. Its plan looks like this excerpt.

```json
{
  "projectName": "orders-prod",
  "environment": "prod",
  "serviceDir": "/workspace/orders/packages/orders-serv",
  "artifact": {
    "version": "1.2.3",
    "buildId": "20261130-101530-4c92ae-1.2.3",
    "verified": true
  },
  "selected": ["web"],
  "retained": ["serv", "db"],
  "baseline": { "required": true, "state": "verified", "release": "orders-prod-42" }
}
```

In this plan, `selected` says that `web` is being replaced, while `retained` lists `serv` and `db` to keep. `artifact.verified: true` says the local files passed verification. The `baseline` is the prior full deployment that the update relies on. `verified` means a suitable release was found. `not-inspected` means the remote was not checked, `missing` means no release was found, and `unavailable` means it could not be verified.

`artifact.verified` identifies a locally validated artifact. `baseline.state` reports the remote baseline as `not-inspected`, `verified`, `missing` or `unavailable`. Use `--plan --inspect-remote` to read it. Deployment checks the conditions again at execution time. Offline packaging produces an archive, apply scripts and a target file. With app version `1.2.3` and `--output .hai/orders-test.tar`, the CLI reports the absolute path to `.hai/orders-test-1.2.3/orders-test-1.2.3.tar`. The remote host retains SSH deployment steps and results, identified by the deployment ID printed in the terminal. [Deployment artifacts, steps and results](deploy.en.md)

<a id="upgrade-report"></a>

## Upgrade preflight report

For example, to prepare `orders` for a team-approved upgrade to `1.2.3`, run `hai upgrade 1.2.3` to compare that release with the project's dependencies. The command prints its report. The version here illustrates the fields. When you run it, select an exact published version.

| Field | Data and interpretation |
| --- | --- |
| `version`, `releaseComplete`, `modified` | Requested exact version, whether the inspected release is complete, and whether preflight changed the project. `modified` is always `false` |
| `releases[]` | Package name, availability and issues. `release-or-artifact-unavailable` covers failed registry or artifact checks |
| `drift[]` | For each consuming `package.json`, includes package name, resolved declaration, installed version if available, and issues. Issues include `declared-version-drift`, `installed-version-drift`, `not-installed` and `lock-version-drift` |
| `skills[]` | Template Skill name and status. `missing` marks a missing local file, `current` matches the target release, and `customized-or-older` indicates different content |
| `dirtyFiles[]`, `customizations` | Git status lines and detected override and patch names. Review these to prepare for an upgrade |

This excerpt uses a fictional version to show a complete release with local dependency differences.

```json
{
  "version": "1.2.3",
  "releaseComplete": true,
  "modified": false,
  "drift": [
    {
      "package": "@h-ai/core",
      "source": "packages/orders-serv/package.json",
      "declared": "1.2.2",
      "installed": "1.2.2",
      "issues": ["declared-version-drift", "installed-version-drift", "lock-version-drift"]
    }
  ]
}
```

With `releaseComplete: true`, the command can exit successfully while listing dependency differences. Use `drift` to identify the workspaces that need updates. [Upgrade preflight command](../function/cli.en.md#diagnostics)
