# Release, verify and roll back

This walkthrough uses a Fullstack order console with Deploy enabled. Run deployment commands from the project root. The `test` environment must already be isolated and configured. Prepare the SSH identity, container runtime, directories, and ports on the target first. For a first release, also verify DNS, HTTPS, persistent data, and backups. [Target setup](../configuration/delivery.en.md)

<a id="inspect-release-plan"></a>

## Check the environment, artifacts, and services

Use the local plan to confirm the target and artifacts. Inspect the remote host to find a successful baseline.

```sh
# Read the local configuration, target, selected services, and available artifacts.
pnpm run deploy --env test --plan
# Read the successful baseline over SSH.
pnpm run deploy --env test --plan --inspect-remote
```

When `baseline.state` is `verified`, `baseline.release` identifies the confirmed remote release. Inspect the host for `not-inspected`. Check the connection for `unavailable`. On a first release with `missing`, perform a full deployment. Ensure the plan names the intended environment. Supply credentials through the operator's private environment or a configured secret source. Use field names when troubleshooting. [Environment and secret sources](../configuration/delivery.en.md#environment)

<a id="deliver-and-verify"></a>

## Deploy the full application

Use a full deployment for a first release or a service topology change. Choose one of the following commands based on how you plan to deliver. The example requires a working container build environment or an existing artifact.

```sh
# Build application images and update the SSH target.
pnpm run deploy --env test --build

# Generate a complete bundle. Follow its README.txt to upload or apply it offline.
pnpm run deploy --env test --build --bundle-only

# To use an existing image batch, replace this path with the actual build output.
pnpm run deploy --env test --artifact-dir .hai/build/docker/example-build-id
```

A full bundle includes a `.tar.gz` archive and companion scripts by default. If you copy only the archive to Linux, extract it and find `APPLY.txt`. Enabling HTTPS or changing its layout requires a full deployment. Bring an existing certificate or prepare the domain and Certbot environment. [Bundle and manual deployment](../configuration/delivery.en.md#offline) · [HTTPS configuration](../configuration/delivery.en.md#certificate)

Verify a user workflow through the public entry point. Sign in with a test account, confirm an existing order is still visible, apply the filter, and reload the page. Record the deployment ID, URL, account role, and result. The screenshot shows the generated Fullstack sign-in page.

![Public sign-in page for a deployed Fullstack app](../images/deployment-login-desktop.png)

## Update only the order page

With a successful full baseline and a change confined to `web`, deploy that service incrementally. Inspect the services to update and retain before executing the deployment. Use the full process for a layout change or a switch between bundled and external middleware.

```sh
# Read the plan. Expect web to change and serv and middleware to stay as they are.
pnpm run deploy --env test --plan --inspect-remote --services web
# Update web and repeat the sign-in, filter, and existing order checks.
pnpm run deploy --env test --build --services web
```

<a id="manage-containers"></a>

## Inspect the current release on the server

After a successful deployment, the tool installs `start.sh`, `stop.sh`, `restart.sh`, `status.sh`, and `logs.sh` in the target deployment directory. Run them as the original deployment user. They use `current` to locate the active release. Start, stop, and restart share the deployment lock. Wait for the active operation if the lock is held.

```sh
# Replace the path with the deployment directory for your target.
cd /opt/hai/apps/order-console-test
./status.sh
# Use the backend's logical service name from the current release.
./logs.sh --tail 50 serv
```

<a id="restart-with-config"></a>

Back up `config/.env.runtime` in the deployment directory before editing it. For Serv, run `./restart.sh serv` after the change. For SvelteKit SSR, use `./restart.sh web`. Check server health and the affected workflow, then sync durable changes back to the source environment. On failure, restore the file and restart. Static web configuration, port, mount, and proxy changes require redeployment. [How runtime configuration is loaded](../configuration/runtime.en.md#restart)

<a id="recover-a-release"></a>

## Verify the remote outcome before recovering

On the target, inspect `result-<deployment-id>.json`, `current`, and the real containers. If the operator loses the connection or the public check fails, reconnect for a read-only inspection. If the remote release has completed and advanced `current`, check the firewall, DNS, and public route. When recovery is `passed`, verify the workflow on the previous version. For `failed`, `stopped`, or an unknown outcome, retain the logs and result file and identify the stage that failed.

Read the records in the target deployment directory.

```sh
# Replace the example with the deployment ID from CLI output.
DEPLOYMENT_ID=example-deployment-id
# The result contains stage, exitCode, and recoveryStatus.
if [ -f "result-$DEPLOYMENT_ID.json" ]; then
  cat "result-$DEPLOYMENT_ID.json"
fi
# current records the last release that passed the health check.
if [ -f current ]; then
  cat current
fi
```

On a first release that has yet to succeed, `current` and the management scripts might not exist.

To roll back after a successful release, use the matching previous application artifact and configuration with compatible data and schema. Use the current CLI to deploy them as a new full release. Pass the old artifact and omit `--build` and `--services`. Use the new deployment ID to verify health and business behavior. The deployment tool restores containers and configuration. Schema migrations, sent notifications, and completed payments each have their own recovery procedure. Back up data volumes, credentials, and the server backend ledger together. [Recovery states and rollback procedure](../configuration/delivery.en.md#rollback)
