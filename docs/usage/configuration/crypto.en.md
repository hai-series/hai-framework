# @h-ai/crypto Configuration

[简体中文](crypto.md) · [English](crypto.en.md) · [日本語](crypto.ja.md) · [README](../../../packages/crypto/README.en.md)

[Quick start](../function/crypto.en.md#quick-start) · [API reference](../function/crypto.en.md#api-reference) · [Data structures](../data/crypto.en.md) · [Settings and owners](#configuration-fields)

<a id="crypto-configuration-files"></a>

## Configuration entry

The host calls `crypto.init()` directly. In the desktop sample, Vite reads `config/_crypto.yml` and passes only the public `transport` settings to the client. During development use `HAI_CRYPTO_TRANSPORT_KEYEXCHANGEPATH` to match the server path. This loader skips mode files for builds. Rebuild after changes.

Algorithm options, transport-manager parameters and registry TTL/quotas are code arguments documented in [call options](../function/crypto.en.md#call-options).

HTTP file settings belong to `config/_serv.yml` and `config/_kit.yml`; see [Serv](serv.en.md) and [Kit](kit.en.md). Cache backend file settings belong to [Cache](cache.en.md). Trusted server startup supplies production private keys; never place production keys in public configuration.

<a id="configuration-fields"></a>

## Transport keyring supplied by the host

At startup, a Fullstack service using transport encryption passes `HAI_CRYPTO_TRANSPORT_SERVERKEYRING` to `crypto.transport.parseServerKeyRing`. It accepts a JSON string or an equivalent object. All fields below are required and have no defaults.

| Field | Type and limits | Purpose |
| --- | --- | --- |
| `activeKeyId` | 1–64 ASCII letters, digits, underscores or hyphens | Version for new handshakes. Must exist in `keys`. |
| `keys` | Version-to-key-pair map with the same ID format | Older versions can remain available to active sessions during rotation. |
| `keys.<version>.publicKey` | Nonempty string of at most 4096 UTF-8 bytes | Public key for this version. |
| `keys.<version>.privateKey` | Nonempty string of length at most 4096 | Matching private key, read only on the server. |

`parseServerKeyRing` checks the structure and returns `INVALID_KEY` on failure. [`createServer`](../function/crypto.en.md#transport) then checks each key pair. After replacing the keyring, restart the service and check a fresh handshake and sign-in. Keep the keyring out of diagnostic output.

Example applications read `HAI_CRYPTO_TRANSPORT_SERVERKEYRING` from `.env.dev` and `.env.test`. These example-only keys can be committed so a clone runs without test-generated fallback keys. Production uses separate private keys in `.env.prod.local` or a Secret Manager. Every environment validates the actual keyring; missing, malformed or mismatched keys prevent startup.
