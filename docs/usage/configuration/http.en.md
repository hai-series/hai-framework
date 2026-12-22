# HTTP, clients and transport

[简体中文](http.md) · [English](http.en.md) · [日本語](http.ja.md) · [Configuration index](README.en.md)

[Mount a Serv API](#listen) · [Origins and proxies](#cors) · [Refresh a cookie in production](#refresh) · [Use a SvelteKit hook](#hooks) · [Check transport limits](#transport) · [Connect a client](#client)

<a id="listen"></a>

## Mount a Serv API

For a standalone API pass the HTTP settings in `_serv.yml` to `serv.createApp`, then listen on the configured port. Check the public API prefix through the gateway.

Start Serv with the following `config/_serv.yml` settings. Request the health endpoint and an API route separately. Only use a wildcard bind address on networks intended to reach the service.

```yaml schema=@h-ai/serv:ServConfigSchema
server: { host: 0.0.0.0, port: 3000 }
http:
  apiPrefix: /api/v1
  trustedProxies: auto
  access: false
  health: { path: /health, readyPath: /ready }
  openapi: false
  docs: false
transport: false
```

[serv](serv.en.md)

<a id="cors"></a>

## Origins and proxies

Test allowed browser origins and the actual upstream proxy chain independently. Trust forwarded addresses only from configured hops.

Use the browser origin and the address of the actual upstream proxy. Test a permitted origin and a second, unlisted origin in a browser.

```yaml schema=@h-ai/serv:ServConfigSchema
http:
  trustedProxies: [192.0.2.10]
cors:
  origin: https://app.example.invalid
  credentials: true
  allowedHeaders: [Authorization, Content-Type, X-Requested-With, X-Hai-Reauthentication, X-Hai-Terminal]
  exposedHeaders: []
```

[request-access](request-access.en.md)

<a id="refresh"></a>

## Refresh a cookie in production

Verify the external scheme, domain and cookie path against the refresh route. Test a refresh through the production HTTPS gateway and a subsequent authenticated request.

[serv](serv.en.md)

<a id="hooks"></a>

## Use a SvelteKit hook

Pass `_kit.yml` settings to `kit.createHandle`. Verify the session in the request context before using a server guard.

For SvelteKit the host reads `config/_kit.yml`. This example is for local testing. Verify the resulting request ID and session in the server hook.

```yaml schema=@h-ai/kit:KitConfigSchema
server: { host: 127.0.0.1, port: 3000 }
transport: false
```

[kit](kit.en.md)

<a id="transport"></a>

## Check transport limits

Use the same handshake and API paths on the browser and server. Check the encoded request size, service limit and gateway limit with a near-limit upload.

Check the key exchange path and the attachment route together. This override gives one matching route an 8 MiB plaintext budget. Account separately for the encoded body, gateway limit and feedback module limits.

```yaml schema=@h-ai/serv:ServConfigSchema
transport:
  maxPlaintextBytes: auto
  maxFutureSkewSeconds: 30
  maxRequestAgeSeconds: 300
  routePlaintextBytes:
    /api/v1/feedback/*/attachments: 8388608
  keyExchangePath: /api/v1/_hai/key-exchange
  excludePaths: [/health, /ready]
```

[crypto](crypto.en.md) · [api-contract](api-contract.en.md)

<a id="client"></a>

## Connect a client

Check the base URL and timeout, request a public endpoint, then test token storage and recovery on the target device.

[api-client](api-client.en.md)
