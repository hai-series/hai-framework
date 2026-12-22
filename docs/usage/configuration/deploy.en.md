# @h-ai/deploy Configuration

[简体中文](deploy.md) · [English](deploy.en.md) · [日本語](deploy.ja.md) · [README](../../../packages/deploy/README.en.md)

[Quick start](../function/deploy.en.md#quick-start) · [API reference](../function/deploy.en.md#api-reference) · [Data structures](../data/deploy.en.md)

<a id="configuration-entry"></a>

## Configuration sources

The CLI reads the `deploy` object in `hai.json` at the project root. In a workspace, pass the actual service directory to `hai deploy` so it can read that service's dependencies and `config/_*.yml` files. Choose the mode with `--env` or the interactive prompt. Unattended runs require `--env`. The environment directory must contain `.env.<mode>`, which can be empty. The CLI uses the service directory if it has its own `.env`, otherwise the workspace root. Override that directory with `--env-dir`. [CLI project configuration](cli.en.md)

Pass the contents of the same `deploy` object to `deploy.init(config)` in the SDK. `config.environment` sets the SDK default and `options.environment` takes precedence for one call. An explicit mode requires its environment file and adds a suffix to the resource project name, such as `orders-test`. With no mode specified, the SDK tries to read the `prod` environment, allows `.env.prod` to be absent and keeps the project name `orders`.

Settings take precedence in this order, from highest to lowest. Process environment, `.env.<mode>.local`, `.env.local`, `.env.<mode>`, `.env`, file values, then schema defaults. Override deploy settings with `HAI_DEPLOY_*` variables such as `HAI_DEPLOY_PROVIDER_SSH_HOST`. Put credentials in the Git-ignored mode-specific private file or inject them into the process. During delivery, the CLI fills in missing process variables from the local credentials file. Read-only plans skip that step. Use `.env.example` to list variables. [Environment and credential records](../data/deploy.en.md#environment-records)

The CLI reads the files again on the next run. SDK callers reinitialize Deploy after changing the target configuration. For Docker targets, applying a release updates the containers, public entry point and managed runtime configuration. Vercel receives prebuilt output and the deployment flow synchronizes project environment variables with the platform. Image builds, download sources and native packages use other sections of the project configuration. [Build and download configuration](cli.en.md#haijson)

## Configuration fields

Paths in the tables start at the project root `hai.json`. Omit the `deploy.` prefix in SDK input.

### Environment

| Path | Type and values | Required or default | Purpose |
| --- | --- | --- | --- |
| `deploy.environment` | String starting with an ASCII letter or digit, followed by ASCII letters, digits, `_` or `-` | Optional | SDK default mode. `production` maps to `prod` and `development` maps to `dev`. `local` and `example` are reserved. Modes such as `test` and `preview` are chosen by the project |

### Provider

| Path | Type and values | Required or default | Purpose |
| --- | --- | --- | --- |
| `deploy.provider` | Object | Required | Holds the deployment provider settings |
| `deploy.provider.type` | `docker-ssh`, `vercel` | Required | Selects a container host or Vercel |
| `deploy.provider.token` | Non-empty string | Required for Vercel | Token for the Vercel project. Inject it with `HAI_DEPLOY_PROVIDER_TOKEN` |

Docker targets consume image artifacts. Vercel consumes version `3` of `.vercel/output`. SvelteKit projects must install and use `@sveltejs/adapter-vercel`. [Delivery entry points and status](../function/deploy.en.md#delivery)

<a id="docker-connection"></a>

### Docker host connection and engine

| Path | Type and values | Required or default | Purpose |
| --- | --- | --- | --- |
| `deploy.provider.ssh` | Object | Required for online deployment or remote inspection, optional for offline packaging | Connects to the host using the local OpenSSH client |
| `deploy.provider.ssh.host` | Hostname, IP address or OpenSSH host alias | Required with `ssh` | Target host. Used to form the default URL without HTTPS settings |
| `deploy.provider.ssh.username` | Login name starting with an ASCII letter or underscore | Required with `ssh` | Login user on the target |
| `deploy.provider.ssh.port` | Integer, 1–65535 | `22` | SSH port |
| `deploy.provider.ssh.auth` | `key`, `password` | Optional. A non-empty password selects password authentication, otherwise key authentication applies | An explicit `key` takes precedence over a password in the same configuration |
| `deploy.provider.ssh.password` | Non-empty string | Required for password authentication | Up to 1023 UTF-8 bytes, without CR, LF or NUL |
| `deploy.provider.ssh.identityFile` | Non-empty path | Optional | Private key. OpenSSH uses its agent or default keys when omitted |
| `deploy.provider.ssh.knownHostsFile` | Non-empty path | Optional | Host key file. Defaults to the OpenSSH location |
| `deploy.provider.ssh.strictHostKeyChecking` | Boolean | `true` | Ordinary deployment uses `accept-new`, which accepts new hosts and rejects changed keys for known hosts. Set `false` to disable strict checking |
| `deploy.provider.ssh.connectTimeoutSeconds` | Positive integer, seconds | `10` | SSH connection timeout |
| `deploy.provider.remote` | Object | Optional | Holds the remote directory and engine settings |
| `deploy.provider.remote.baseDir` | Absolute Unix path | `/opt/hai/apps` | Base directory writable by the login user. `..` path segments are prohibited |
| `deploy.provider.remote.runtime` | `auto`, `docker`, `podman` | `auto` | Server engine. `auto` prefers Podman when available |
| `deploy.provider.remote.dockerMode` | `default`, `rootless` | Default engine rules when omitted | `rootless` requires `runtime: docker` and uses the SSH user's own Docker socket |

A project's first release, partial updates, verification and recovery use the same host, login user and engine storage. The staged SDK release API also requires an explicit engine, an absolute `knownHostsFile` with the host key already recorded and an absolute `identityFile` when using key authentication. [Staged release target requirements](../function/deploy.en.md#programmatic-release-verification)

<a id="public-entry"></a>

### Docker public entry point

| Path | Type and values | Required or default | Purpose |
| --- | --- | --- | --- |
| `deploy.provider.expose` | Object | Required for Docker | Container port, host listener and optional HTTPS |
| `deploy.provider.expose.type` | `port` | `port` | Publishes a host port |
| `deploy.provider.expose.containerPort` | Integer, 1–65535 | `3000` | Fallback container port. The port for that role in the artifact takes precedence |
| `deploy.provider.expose.hostPort` | Integer, 1–65535 | Required | Host HTTP port. Must differ from the HTTPS port when Hai manages TLS |
| `deploy.provider.expose.hostAddress` | Specific IPv4 or IPv6 address | Required with `publicUrl` | Backend listener for an external HTTPS gateway. Wildcard binds are prohibited |
| `deploy.provider.expose.publicUrl` | HTTPS origin, up to 300 characters | Required with `hostAddress` and mutually exclusive with `https` | Public scheme, host and optional port. A root slash is allowed. Credentials, application paths, queries and fragments are prohibited |
| `deploy.provider.expose.https` | Object | Optional, mutually exclusive with `publicUrl` | Lets Hai manage TLS on the target |
| `deploy.provider.expose.https.type` | `files`, `letsencrypt` | Required with `https` | Copies existing PEM files or gets and renews a certificate through Certbot |
| `deploy.provider.expose.https.domain` | DNS name, up to 253 characters | Required with `https` | Sets the certificate and public host identity. Let’s Encrypt requires one public domain |
| `deploy.provider.expose.https.port` | Integer, 1–65535 | `443` | Host HTTPS port |
| `deploy.provider.expose.https.redirectHttp` | Boolean | `true` | Redirects ordinary HTTP requests with status 308. Health routes and ACME challenges have their own rules |
| `deploy.provider.expose.https.certificateFile` | Non-empty path | Required for `files` | PEM full chain valid for the domain. Absolute or relative to the project root |
| `deploy.provider.expose.https.privateKeyFile` | Non-empty path | Required for `files` | Matching unencrypted PEM private key. Absolute or relative to the project root |
| `deploy.provider.expose.https.email` | Email address | Required for `letsencrypt` | ACME account contact |
| `deploy.provider.expose.https.acceptTerms` | `true` | Required for `letsencrypt` | Set after accepting the terms. HTTP-01 requires `hostPort: 80` |
| `deploy.provider.trustedEdgeProxies` | Array of IPv4, IPv6 or CIDR entries, up to 1000 entries | Optional | Hai's Nginx trusts forwarding information from those peers. Use the addresses that the container sees, including after Rootless forwarding |

The artifact's `webBasePath` sets the public application path. Rebuild images to change that path. Create a new full deployment bundle to change the public domain, bind address, TLS or proxy topology. [Web path and release topology (Chinese)](delivery.en.md#subpath)

<a id="services"></a>

### Cloud middleware provisioners

`deploy.services` and each of its service objects are optional. If you configure a provisioner, every field in its row is required and has no default. Values other than email addresses are non-empty strings. Supply provisioning credentials for the cloud resources selected by the application.

| Path | Type and values | Purpose |
| --- | --- | --- |
| `deploy.services.db.provisioner`, `deploy.services.db.apiKey` | `neon`, string | Creates or reuses Neon PostgreSQL |
| `deploy.services.cache.provisioner`, `deploy.services.cache.email`, `deploy.services.cache.apiKey` | `upstash`, email address, string | Creates or reuses Upstash Redis. New instances use AWS `us-east-1` and TLS. An existing instance retains its region |
| `deploy.services.storage.provisioner`, `deploy.services.storage.accountId`, `deploy.services.storage.apiToken`, `deploy.services.storage.accessKeyId`, `deploy.services.storage.secretAccessKey` | `cloudflare-r2`, four strings | Manages R2 buckets with the Cloudflare account and API token, and connects to the S3 API with the access keys |
| `deploy.services.email.provisioner`, `deploy.services.email.from`, `deploy.services.email.apiKey` | `resend`, email address, string | Reuses Resend. Use a sender on a verified domain and an API key that can list domains |
| `deploy.services.sms.provisioner`, `deploy.services.sms.signName`, `deploy.services.sms.accessKeyId`, `deploy.services.sms.accessKeySecret` | `aliyun`, three strings | Reuses an enabled Alibaba Cloud SMS account and an approved signature. Initialization checks for non-empty values. Sending a real message verifies permissions |

Configure existing database, Redis or storage connections through the owning module's runtime settings and environment variables. Provisioners can be used with Docker or Vercel. [Runtime environment and external services (Chinese)](delivery.en.md#roles)

<a id="container"></a>

### Container settings

| Path | Type and values | Required or default | Purpose |
| --- | --- | --- | --- |
| `deploy.container` | Object | Optional | Holds self-hosted S3 and Compose settings for Docker |
| `deploy.container.s3Engine` | `rustfs`, `minio` | `rustfs` | Chooses the bundled S3 implementation. The application still uses `storage.type: s3` |
| `deploy.container.compose` | Object | Optional, Docker targets only | Adds Compose settings for existing application roles |
| `deploy.container.compose.services` | Object | Required with `compose` | Contains `serv` and `web` from the project's topology. Each is optional |
| `deploy.container.compose.services.serv.extra_hosts` | Object mapping names to IPv4 or IPv6 addresses | Optional | Adds host mappings to the backend container |
| `deploy.container.compose.services.web.extra_hosts` | Object mapping names to IPv4 or IPv6 addresses | Optional | Adds host mappings to the browser-site container |

Hostnames are limited to 253 characters and must be unique without regard to case. Reserved names are `localhost`, `serv`, `web`, `gateway`, `certbot`, `db`, `cache`, `storage`, `vecdb`, `ldap`, `email` and `sms`. Roles are checked against the artifact's full topology. A partial build can retain settings for other roles in that topology.

## Configuration examples

Each YAML example contains a complete `deploy` object. For the CLI, convert it to JSON and put it in the `deploy` field of the project root `hai.json`. Keep the other sections such as `build`. Replace the sample domains, paths and email address with real values.

<a id="offline-http"></a>

### Package a test release with HTTP

Prepare the complete `orders` image build and expose port `8080` on the target Linux host. This configuration uses the container-port fallback of `3000`. Choose `test` for deployment to get the target project name `orders-test`.

```yaml schema=@h-ai/deploy:DeployConfigSchema
environment: test
provider:
  type: docker-ssh
  expose:
    hostPort: 8080
```

With `.env.test` in place, run `hai deploy --env test --plan` to check the project, build batch and port. Add `--yes --bundle-only` to package the release for offline delivery. After applying it on the target, check the application's health route on the target's HTTP port `8080`. For online transfer, populate `HAI_DEPLOY_PROVIDER_SSH_HOST`, `HAI_DEPLOY_PROVIDER_SSH_USERNAME` and the applicable authentication settings in `.env.test.local`. [Offline delivery workflow](../function/deploy.en.md#offline-delivery)

<a id="rootless-docker-external-https"></a>

### Publish Rootless Docker behind an existing HTTPS gateway

A gateway on the same host forwards requests from `https://app.example.com` to `http://127.0.0.1:18070`. Give the SSH user its own Rootless Docker service and write access to the example directory.

```yaml schema=@h-ai/deploy:DeployConfigSchema
environment: prod
provider:
  type: docker-ssh
  ssh:
    host: deployment.example.com
    username: deploy
  remote:
    baseDir: /home/deploy/hai-apps
    runtime: docker
    dockerMode: rootless
  expose:
    hostAddress: 127.0.0.1
    hostPort: 18070
    publicUrl: https://app.example.com
```

Configure the gateway's certificate and domain and have it set the Host, client address and scheme headers. If Hai's Nginx needs to trust the forwarded scheme, set `trustedEdgeProxies` to the gateway address the container actually sees. Run `hai deploy --env prod --plan` to check both entry points. After a full release, exercise the health route and login redirects through the public domain. [Gateway setup and acceptance checks (Chinese)](delivery.en.md#gateway)

<a id="managed-https"></a>

### Install or obtain an HTTPS certificate on the target

To install an existing certificate for `orders` in an isolated network, prepare the PEM full chain and private key for `orders.example.com` and make ports `8080` and `443` available. Packaging checks the certificate and copies the files to the private archive.

```yaml schema=@h-ai/deploy:DeployConfigSchema
provider:
  type: docker-ssh
  expose:
    hostPort: 8080
    https:
      type: files
      domain: orders.example.com
      certificateFile: certs/fullchain.pem
      privateKeyFile: certs/privkey.pem
```

With public DNS and network access to the CA, use Let’s Encrypt. Point the domain at the target and open ports `80` and `443` first. Replace the sample email with the actual contact and accept the terms before using this configuration.

```yaml schema=@h-ai/deploy:DeployConfigSchema
provider:
  type: docker-ssh
  expose:
    hostPort: 80
    https:
      type: letsencrypt
      domain: orders.example.com
      email: ops@example.com
      acceptTerms: true
```

After a full release, check the certificate, the application's health route and redirection of an ordinary HTTP request from a client. Handle certificate private keys, issuance state and releases containing certificates as private files. [Certificate issuance and switching (Chinese)](delivery.en.md#certificate)

<a id="container-host-mapping"></a>

### Resolve an internal database name from the backend container

The `orders` artifact includes `serv`. If the target network requires an existing database name to resolve to a particular private address, include a host mapping in a full release. The database connection and TLS verification can keep using the same hostname.

```yaml schema=@h-ai/deploy:DeployConfigSchema
provider:
  type: docker-ssh
  expose:
    hostPort: 8080
container:
  compose:
    services:
      serv:
        extra_hosts:
          db.intranet.example: 192.0.2.25
```

Replace the sample IP with a reachable address. Set the database host and credentials in the application's runtime environment. After the full release, check DNS resolution from the backend container and exercise a request that uses the database. [Database runtime configuration](reldb.en.md)

<a id="vercel-prebuilt"></a>

### Deliver a prebuilt site to Vercel

Generate `.vercel/output` with the Vercel adapter. Put the real token in `.env.prod.local` as `HAI_DEPLOY_PROVIDER_TOKEN`. This application uses PostgreSQL and configures the Neon provisioner. Inject the Neon key via `HAI_DEPLOY_SERVICES_DB_APIKEY`. The configuration loader expands the placeholders. SDK code that initializes Deploy directly passes the resolved values.

```yaml schema=@h-ai/deploy:DeployConfigSchema
environment: prod
provider:
  type: vercel
  token: "${HAI_DEPLOY_PROVIDER_TOKEN}"
services:
  db:
    provisioner: neon
    apiKey: "${HAI_DEPLOY_SERVICES_DB_APIKEY}"
```

Run `hai deploy --env prod --plan` to confirm `serviceDir` and validate the prebuilt output. Online delivery creates or reuses the database resource detected by the scan. Use the deployment ID and status to check the release on Vercel and open a page that uses the database from a public network. [Platform deployment results](../data/deploy.en.md#deployment-results)

<a id="http-rate-limit-deployment"></a>

### Deploy Serv or Kit with HTTP rate limiting enabled

Set `http.rateLimit` in the application's `config/_serv.yml` or `config/_kit.yml` and inject an atomic rate-limit store at application startup. Multiple instances share the same Redis, namespace and limits. Use `http.trustedProxies: auto` with the Hai-managed private entry point or specify the actual proxy IPs or CIDRs when managing the entry point yourself. Send requests from one client to different instances through the public domain and confirm they draw from the same quota. [Serv rate-limit example](serv.en.md#rate-limit-config-example) · [Kit rate-limit example](kit.en.md#rate-limit-config-example)
