# Request origin, schedules and transport

[简体中文](request-access.md) · [English](request-access.en.md) · [日本語](request-access.ja.md) · [Configuration index](README.en.md)

[Choose the host](#entry) · [Test route rules](#rules) · [Confirm the client address](#proxy) · [Ship a separate YAML file](#file) · [Trace a rejection](#diagnostics) · [Verify the policy](#tests)

<a id="entry"></a>

## Choose the host

Use `_serv.yml` for the API or `_kit.yml` for the SvelteKit host. Pass `http.access` through the host’s HTTP configuration. Check business permissions separately.

In `_serv.yml`, restrict the partner endpoint to POST requests from the integration network on workdays. Confirm that Serv receives the configured path after proxy routing.

```yaml schema=@h-ai/serv:ServConfigSchema
http:
  trustedProxies: auto
  access:
    rules:
      - id: partner-sync
        paths: [/api/v1/external/sync]
        methods: [POST]
        allowIps: [192.0.2.0/24]
        timezone: Asia/Shanghai
        windows:
          - { days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' }
```

For a SvelteKit project, apply the equivalent rule in `_kit.yml`. This sample has transport encryption off. Match that setting to the client before testing.

```yaml schema=@h-ai/kit:KitConfigSchema
http:
  trustedProxies: auto
  access:
    rules:
      - id: partner-api
        paths: [/yyy/api/v1/external/**]
        allowIps: [192.0.2.0/24]
        timezone: Asia/Shanghai
        windows:
          - { days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' }
transport: false
```

[serv](serv.en.md) · [kit](kit.en.md)

<a id="rules"></a>

## Test route rules

Test a matching path, a neighboring path and both sides of the time window. When the encryption rule is absent the host transport setting and exclusions apply. Keep the external integration path separate from the administration API.

In a service using transport encryption, scope each rule to the exact route family. Compare the external integration route with an internal route that requires an encrypted request. Resource permissions still apply to both.

```yaml schema=@h-ai/serv:ServConfigSchema
transport:
  keyExchangePath: /api/v1/_hai/key-exchange
http:
  access:
    rules:
      - id: partner-sync
        paths: [/api/v1/external/**]
        encryption: disabled
        allowIps: [192.0.2.0/24]
        timezone: Asia/Shanghai
        windows:
          - { days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' }
      - id: management
        paths: [/api/v1/internal/**]
        encryption: required
```

[core](core.en.md)

<a id="proxy"></a>

## Confirm the client address

Set `http.trustedProxies` for direct upstreams. `trustedEdgeProxies` applies to generated Nginx. An address condition fails without a trusted client IP.

For the generated gateway, replace the sample address with the upstream that actually connects to it. Inspect the resolved client address before relying on the policy.

```yaml schema=@h-ai/deploy:ProviderConfigSchema
type: docker-ssh
expose: { hostPort: 18080, containerPort: 3000 }
trustedEdgeProxies: [192.0.2.10/32]
```

[serv](serv.en.md)

<a id="file"></a>

## Ship a separate YAML file

Use `http.access: { file: ./config/security/request-access.yml }`. Move `rules` to the file and keep `transport` in the host config. Verify the mount and restart the service after the change.

Save only this policy in `config/security/request-access.yml`. Test an allowed address and the explicitly denied `192.0.2.7` during the same open window.

```yaml schema=@h-ai/core:RequestAccessPolicySchema
rules:
  - id: partner-read
    paths: [/api/v1/external/**]
    methods: [GET, HEAD]
    allowIps: [192.0.2.0/24, '2001:db8::/32']
    denyIps: [192.0.2.7]
    timezone: Asia/Shanghai
    windows:
      - { days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' }
  - id: scheduled-sync
    paths: [/api/v1/sync]
    methods: [POST]
    allowIps: [198.51.100.8]
```

Reference that file in the Serv process environment. A container needs a readable path inside the container. Restart the service after changing its startup configuration.

```dotenv
HAI_SERV_HTTP_ACCESS='{"file":"./config/security/request-access.yml"}'
HAI_KIT_HTTP_ACCESS='{"file":"./config/security/request-access.yml"}'
```

[deploy](deploy.en.md)

<a id="diagnostics"></a>

## Trace a rejection

Compare the gateway path with the path seen by the service. Check source, schedule, transport and resource authorization in that order.

[core](core.en.md)

<a id="tests"></a>

## Verify the policy

Repeat allowed and denied requests after restart, including an overnight window and the largest supported payload.

[core](core.en.md)
