# Builds, deployment and recovery

[简体中文](delivery.md) · [English](delivery.en.md) · [日本語](delivery.ja.md) · [Configuration index](README.en.md)

[Review the deployment plan](#roles) · [Mount under a subpath](#subpath) · [Publish a static website](#pages) · [Separate build and runtime values](#environment) · [Check target connectivity](#ssh) · [Use an external HTTPS gateway](#gateway) · [Check certificates](#certificate) · [Select the release scope](#release) · [Transfer an offline release](#offline) · [Preserve state](#baseline) · [Recover or roll back](#rollback)

<a id="roles"></a>

## Review the deployment plan

Check `build` and `deploy` in `hai.json`. Verify services, target and artifacts in the plan. Confirm download sources and proxy settings before building. Check database, cache and object store endpoints from the service network.

Run `pnpm run deploy --env prod --plan` to inspect the service set. For image builds, `--concurrency` accepts 1 or 2 and defaults to 2. With `--runtime auto` the builder prefers Podman. Use the artifact directory reported by that build.

[cli](cli.en.md) · [deploy](deploy.en.md)

<a id="subpath"></a>

## Mount under a subpath

Set `PUBLIC_BASE_PATH` before the build. Configure a separate frontend’s API address independently. Test a deep link, sign-in redirect, static asset and API request through the proxy.

If the gateway only exposes `/somepath/`, align the Serv routes with that prefix. Check the proxy, probes and the browser API base together. Use the same prefix in the public build setting.

```yaml
http:
  apiPrefix: /somepath/api/v1
  health:
    path: /somepath/health
    readyPath: /somepath/ready
  docs:
    path: /somepath/docs
    requireAuth: true
  openapi:
    path: /somepath/openapi.json
```

[cli](cli.en.md)

<a id="pages"></a>

## Publish a static website

Choose static output for a website without server-only routes. Check the Pages base path and reload a nested page directly after publishing.

For the website template, run `HAI_BUILD_STATIC=1 PUBLIC_BASE_PATH=/docs-site pnpm build` in a POSIX shell. Omit the base path for a root domain. Set these values on the build process itself. For a native app, configure the API URL separately and omit the website base path.

[cli](cli.en.md)

<a id="environment"></a>

## Separate build and runtime values

Keep private values in the target runtime environment. Rebuild for public values embedded in frontend bundles. Check required variables without printing their contents.

The deployed backend reads `config/.env.runtime` at startup. Keep the delivery archive private. Restart the affected backend after changing runtime values. A new deployment may replace local edits, so keep the intended values in the source used to prepare the next release.

[runtime](runtime.en.md)

<a id="ssh"></a>

## Check target connectivity

Verify SSH access, container engine, port mappings and service endpoints with the deployment identity. Check whether middleware is shared or managed by this release.

Use these resolved Deploy settings as a test example. Supply your own host, identity file and ports. The deployment account must be able to use the selected engine and read the target directory.

```json schema=@h-ai/deploy:DeployConfigSchema
{
  "environment": "test",
  "provider": {
    "type": "docker-ssh",
    "ssh": { "host": "server.example.invalid", "username": "deploy", "port": 22, "auth": "key", "identityFile": "/home/operator/.ssh/orders", "strictHostKeyChecking": true, "connectTimeoutSeconds": 10 },
    "remote": { "baseDir": "/opt/hai/apps", "runtime": "auto" },
    "expose": { "hostPort": 18080, "containerPort": 3000 }
  },
  "services": {},
  "container": { "s3Engine": "rustfs" }
}
```

For Vercel, use a separate provider configuration and pass the token from the deployment environment.

```json schema=@h-ai/deploy:DeployConfigSchema
{
  "provider": { "type": "vercel", "token": "${VERCEL_TOKEN}" }
}
```

[deploy](deploy.en.md)

<a id="gateway"></a>

## Use an external HTTPS gateway

Check the upstream port, public route prefix and trusted proxies. Verify the health route and a signed-in request from outside the service network.

[serv](serv.en.md)

<a id="certificate"></a>

## Check certificates

Identify which component terminates TLS. Verify the certificate for the public hostname there. Keep private keys on the target.

For an existing certificate, verify the public domain, certificate chain and private key file paths before preparing the release.

```json schema=@h-ai/deploy:DeployConfigSchema
{
  "provider": {
    "type": "docker-ssh",
    "expose": {
      "hostPort": 80,
      "https": {
        "type": "files",
        "domain": "app.example.com",
        "certificateFile": "./certs/fullchain.pem",
        "privateKeyFile": "./certs/privkey.pem"
      }
    }
  }
}
```

For automatic issuance, confirm DNS, inbound connectivity and the terms of the issuing service first. The example assumes that the operator has accepted the terms.

```json schema=@h-ai/deploy:DeployConfigSchema
{
  "provider": {
    "type": "docker-ssh",
    "expose": {
      "hostPort": 80,
      "https": {
        "type": "letsencrypt",
        "domain": "app.example.com",
        "email": "ops@example.com",
        "acceptTerms": true
      }
    }
  }
}
```

[deploy](deploy.en.md)

<a id="release"></a>

## Select the release scope

Compare with the last successful baseline. Review the full plan when shared infrastructure changes. For an incremental update verify which services will be replaced.

Use a complete artifact for the first deployment. A later web-only build can select `--services web` with `--build` after checking the installed service set. Compare the resulting health checks with the selected release.

[deploy](deploy.en.md)

<a id="offline"></a>

## Transfer an offline release

Copy the archive, verify it, and use the supplied deployment instructions on the target. Check engine permissions, free space and required configuration before starting services.

Use `pnpm run deploy --env prod --build --bundle-only` to prepare an archive without applying it. Check `manifest.json` and `APPLY.txt` before transferring it. Verify the engine, target architecture and accessible volumes with the same account that will apply the release.

[deploy](deploy.en.md)

<a id="baseline"></a>

## Preserve state

Keep persistent credentials and volumes outside replaceable artifacts. Back up application data separately and record the verified release baseline.

The current release record identifies the last successful deployment. Back up application data and persistent credentials separately. Preserve the artifact directory for the version you may need to restore.

[deploy](deploy.en.md)

<a id="rollback"></a>

## Recover or roll back

Distinguish recovery of a failed deployment from a later rollback. Verify versions, configuration, health and an order lookup. Database changes need their own recovery plan.

If the update fails, check `recoveryStatus` or `remoteRecovery`. After `passed`, verify an actual request against the previous release. When recovery fails, keep the logs, compare the old health path and ports, then check that the older code can read the current data before attempting another deployment.

[deploy](deploy.en.md)
