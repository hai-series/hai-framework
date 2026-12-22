# Rust pilot for Core, RelDB and Cache

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

Existing applications keep their `@h-ai/*` imports, configuration and build commands. The npm packages include precompiled WebAssembly. Applications need no Cargo installation or separate binding. Migrated code has no JS fallback. The host must allow synchronous WebAssembly compilation. Roll back by restoring the previous verified application release. Native Rust owns its connections and memory and uses the existing tables and cache formats.

## Native Rust

The three crates are local path dependencies and have no crates.io release. See the [sample manifest](pilot/Cargo.toml) and [executable](pilot/src/main.rs). Outside this workspace, point the `path` entries for `hai-core`, `hai-reldb` and `hai-cache` to `rust/core`, `rust/reldb` and `rust/cache` in this repository and keep the default features.

```rust
use hai_cache::{MemoryConfig, cache};
use hai_core::{HaiResult, core};
use hai_reldb::{SqliteConfig, reldb};

fn example() -> HaiResult<()> {
    reldb.init(SqliteConfig::new(":memory:"))?;
    let result = cache.init(MemoryConfig).and_then(|()| {
        let id = core.ok(42)?;
        let row = reldb.sql.get("SELECT ? AS id", &[id.into()])?;
        assert!(row.is_some());
        cache.kv.set("answer", id, None)?;
        assert_eq!(cache.kv.get("answer")?, Some(id.into()));
        Ok(())
    });
    let cache_closed = cache.close();
    let db_closed = reldb.close();
    result.and(cache_closed).and(db_closed)
}
```

| Entry                     | Scope and differences                                                                                                                                                                                                                                                                                                                                      |
| ------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [core](core/src/lib.rs)   | The default features are `control` and `native`. Utilities can be used directly. Optional `core.init(CoreOptions)` loads configuration for validation, reload and watching via `core.config`.                                                                                                                                                              |
| [reldb](reldb/src/lib.rs) | Identifier utilities, SQLite `init`, [sql.get/query/execute/batch](reldb/src/sql.rs), `tx.wrapResult` and `close`. Defaults to read-write with WAL for files. Bind `&[SqlValue]` and read rows by column name. Use only the supplied `tx` in a transaction. An `Err` rolls back and preserves the business error.                                          |
| [cache](cache/src/lib.rs) | `init`, [in-memory KV](cache/src/kv.rs), [keys and scan](cache/src/scan.rs), `close`, batch operations, counters, [expiry and conditional writes](cache/src/options.rs), and CAS. For JSON values, `None` means missing and `Some(CacheValue::Null)` means stored null. Unmet conditions return `Ok(false)`. Use `r#type` and `r#match` for Rust keywords. |

Calls are synchronous. `HaiResult<T>` is `Result<T, HaiError>`. Propagate errors with `?` and inspect `error.code`, e.g. `hai:reldb:007` for duplicate entries and `hai:cache:016` for invalid SET options. Errors carry `httpStatus` and messages in Chinese, English and Japanese. Node consumers still check `success` first.

The [error catalog check](pilot/src/bin/error_codes.rs) covers the names, codes and HTTP status values of `HaiCommonError`, `HaiConfigError`, `HaiReldbError` and `HaiCacheError`. Individual drivers return a subset of these errors.

Each process shares one serialized SQLite connection and one memory store. Never wait inside a transaction for another thread to use that connection. Expired keys are purged on the next operation. SQLite and Memory are rejected when production requires shared state.

## Host integration

Native `core.array`, `core.auth`, `core.sanitize.isSensitiveKey` and `core.module.createRuntime` cover collections, session handling, field classification and dependency steps. Native steps use synchronous closures. Node accepts asynchronous callbacks. Failed starts trigger reverse cleanup. Failed cleanup preserves unfinished steps for retry.

`core.config.resolve` takes [EnvironmentInput](core/src/resolver.rs) and a scalar parser and returns an optional JSON value. Use strings for large integers crossing runtimes. Node supplies Zod input schemas and parses YAML scalars on demand. Rust handles branch selection, paths, array bounds and placeholders.

Rust implements shared policies, SQL generation and portable state. The JS bridge owns connection pools, object identity, asynchronous context, Promises, driver calls, Zod and Web Crypto. Native configuration uses JSON values and Rust validation callbacks. File watches check modification times and sizes every 100 ms. Request context is thread-local and captured at pool submission.

Rust selects configuration files, logging overrides and watch intervals. It also defines Redis batch boundaries and the order of column value sources. TypeScript still manages file watchers, callbacks, object descriptors, cycles and asynchronous driver calls. Native Rust uses synchronous interfaces and cannot directly use Zod instances, worker URLs, Promises or JS object prototypes.

Native `core.r#async` supports `delay`, `withTimeout`, `retry`, `serial`, `parallel`, `debounce` and `throttle`. A timeout ends the wait while the running task can still release resources. With the Cache `rate-limit` feature, `core.access.createCacheRateLimitStore` borrows a cache and preserves window expiry using atomic compare-and-swap.

The [dedicated worker](core/src/native/thread.rs) returned by `core.worker.start` runs a stateful Rust closure. Subscribe with `onMessage` and send input, request context and locale with `postMessage`. The worker buffers one pending message and returns a rate limit error when full. Check `exited()` or call `terminate()` to wait for the current callback and retrieve its status.

[Measurements and method (Chinese)](MEASUREMENTS.md)

## Build and verify

Run from the repository root with a Rust 2024 toolchain, C compiler and linker. The development example prints JSON with an ID of 42, zero rows after rollback and a final value of 43 after CAS.

```sh
cargo check --manifest-path rust/Cargo.toml --workspace --all-features --all-targets --locked
cargo fmt --manifest-path rust/Cargo.toml --all --check
cargo clippy --manifest-path rust/Cargo.toml --workspace --all-features --all-targets --locked -- -D warnings
cargo build --manifest-path rust/Cargo.toml --release --locked -p hai-pilot
cargo test --manifest-path rust/Cargo.toml --workspace --all-features --locked
rust/target/release/hai-pilot
```

## Runtime coverage

- [Core](core/src/runtime.rs) counts UTF-16 units in `string`. `time.formatDate` accepts local date components and `time.timeAgo` returns a unit and value. The default `control` feature includes environment merging, dotenv encoding, trusted proxies, access rules, CORS and fixed windows. Node supplies file watches, YAML, Zod, logging, asynchronous context, Intl and Web Crypto. The [native runtime](core/src/native/) includes `core.context`, `core.i18n`, `core.logger`, `core.error.toPublic`, `core.sanitize`, `core.typeUtils`, `core.object`, `core.zodValidation` and `core.worker.createPool`. Memory is process-local.
- [RelDB](reldb/src/providers/mod.rs) defaults to `sqlite` and `dialects`. Use `reldb.schemaColumns(table)` or `tx.schemaColumns(table)` in a transaction to read the columns visible to the current connection. Builders include `reldb.createDdl`, `reldb.createJsonOps`, `reldb.createCrud` and `reldb.pagination.normalize`. Enable `postgres` or `mysql` to pass an existing `postgres::Client` or `mysql::Conn` to `reldb.init(client)?`. Bind application values as parameters. Native sessions are serialized. Pools and SQLite workers use Node drivers. Native rows support integers, floats, text, bytes, booleans and NULL. Cast other database types explicitly. Get an [executable repository](reldb/src/repository.rs) with `reldb.crud.table(config)?`. Use `reldb.sql.queryPage`, `reldb.ddl` and `reldb.prepareSchema` for pagination and migrations. Commit or roll back the handle from `reldb.tx.begin()?`. Dropping an active transaction rolls it back. Use `tx.crud()` and `tx.ddl()` inside transactions.
- [Cache](cache/src/runtime.rs) supports `kv`, `hash`, `list`, `set_`, `zset` and `lock` in memory. Enable `redis` for standalone Redis. Use `let service = cache.init(RedisConfig::new(client))?;`, then `service.kv.get("key")?` and `service.close()?`. Enable `topology` and pass `RedisClusterConfig::new(client)` or `RedisSentinelConfig::new(client)`. Configure credentials, TLS and discovery timeouts on the driver. Reuse cursors only with the same topology, prefix and pattern. CAS, locks and replay share [Redis scripts](cache/src/providers/redis/).
- Each crate groups exports in `lib.rs` and separates configuration, public types, runtime and providers. The [WASM bridge](bindings/wasm/src/lib.rs) converts arguments and results. Large Node modules decompress on first use. Browsers import only shared utilities. Framework builds use the version of Binaryen pinned by pnpm. Browsers inflate the shared text module with bundled fflate. Application builds do not run the generator.

Rebuild after editing Rust. Use matching Rust and Node versions for byte comparisons. Driver tests start temporary Docker containers. Benchmarks report the median of 13 rounds after three warmups. The `compare.mjs` script requires the local JS commit `73e586335`, Git, tar and installed workspace dependencies. It builds both sets of packages with the same settings in a temporary directory. If a baseline is already built, pass its packages directory to `size.mjs` or `bench.mjs`.

```sh
rustup target add wasm32-unknown-unknown
node rust/bindings/build.mjs
node rust/bindings/build.mjs --check
pnpm --filter @h-ai/core build
pnpm --filter @h-ai/reldb --filter @h-ai/cache build
pnpm exec vitest run rust/bindings/tests/compat.test.mjs
node rust/bindings/tests/drivers.mjs
node rust/bindings/tests/topology.mjs
cargo bench --manifest-path rust/Cargo.toml --locked -p hai-pilot --bench operations
node rust/bindings/size.mjs
node rust/bindings/bench.mjs
node rust/bindings/compare.mjs
```

[Apache-2.0](../LICENSE)
