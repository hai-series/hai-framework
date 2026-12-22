# Core、RelDB 和 Cache 的 Rust 试点

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

现有应用继续从 `@h-ai/*` 导入，安装、配置和构建命令不变。npm 包内置预编译 WebAssembly，应用无需安装 Cargo 或单独部署绑定。迁移过的逻辑没有 JS 回退。运行环境须允许同步编译 WebAssembly，回滚应恢复上一个已验证的应用版本。原生 Rust 进程独立管理连接和内存状态，沿用现有表和缓存格式。

## Rust 原生调用

这三个 crate 通过本地路径引用，未发布到 crates.io。参考 [示例项目](pilot/Cargo.toml) 和 [可执行程序](pilot/src/main.rs)。在工作区外引用时把 `hai-core`、`hai-reldb` 和 `hai-cache` 的 `path` 分别指向本仓库的 `rust/core`、`rust/reldb` 和 `rust/cache`，保留默认特性。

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

| 入口                      | 支持范围与差异                                                                                                                                                                                                                                                                   |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [core](core/src/lib.rs)   | 默认开启 `control` 和 `native`。纯工具可直接调用，`core.init(CoreOptions)` 按需加载配置，`core.config` 可校验、重载和监听文件。                                                                                                                                                  |
| [reldb](reldb/src/lib.rs) | 标识符工具、SQLite 的 `init`、[sql.get/query/execute/batch](reldb/src/sql.rs)、`tx.wrapResult` 和 `close`。默认读写、WAL，内存库不持久化。绑定 `&[SqlValue]`，返回按列名索引的行。事务只用回调传入的 `tx`，返回 `Err` 回滚，保留业务错误。                                       |
| [cache](cache/src/lib.rs) | `init`、[内存 KV](cache/src/kv.rs)、[keys 和 scan](cache/src/scan.rs)、`close`。支持批量、计数器、[过期与条件写入](cache/src/options.rs)和 CAS。值为 JSON，`None` 表示缺失，`Some(CacheValue::Null)` 表示存有 null。条件未命中为 `Ok(false)`。关键字写作 `r#type` 和 `r#match`。 |

原生调用同步执行。`HaiResult<T>` 是 `Result<T, HaiError>`，用 `?` 传递失败，用 `error.code` 判断原因，例如唯一键冲突 `hai:reldb:007`、无效写入选项 `hai:cache:016`。错误有 `httpStatus` 和中英日消息。Node 继续先检查 `success`。

[错误定义对照](pilot/src/bin/error_codes.rs)覆盖 `HaiCommonError`、`HaiConfigError`、`HaiReldbError`、`HaiCacheError` 的公开名称、编号和 HTTP 状态。定义齐全不代表所有驱动都会产生每个错误。

每个进程共享一个 SQLite 连接和一个内存实例。连接串行使用，事务回调中不要等待其他线程访问同一连接。过期键在下一次操作时清理。生产要求共享状态时拒绝 SQLite 与 Memory。

## 调用边界

原生 `core.array`、`core.auth`、`core.sanitize.isSensitiveKey` 和 `core.module.createRuntime` 分别处理集合、会话、敏感字段和依赖步骤。原生步骤是同步闭包，Node 可以传异步回调。运行时按依赖顺序启动，失败后逆序清理，清理失败时保留未关闭的步骤。

`core.config.resolve` 接收 [EnvironmentInput](core/src/resolver.rs) 和标量解析回调，返回可选的 JSON 值。配置使用 JSON 数据模型，跨语言传递大整数请使用字符串。Node 从 Zod 导出输入结构，按需用 YAML 解析器转换环境变量，再交回 Rust 选择分支、补全路径、检查索引和替换占位符。

Rust 负责计算规则、生成语句并维护可跨端共享的状态。JS 桥仍需持有数据库连接池、JS 对象和异步上下文，执行 Promise、驱动、Zod 与 Web Crypto 调用。原生配置用 JSON 结构和 Rust 校验回调。文件监听按 100 ms 间隔检测修改时间和大小。请求上下文在线程内有效，原生工作池在提交时复制请求快照。

Rust 决定配置文件顺序、日志覆盖条件、监听间隔、Redis 独立键的批次和仓库字段的取值顺序。TypeScript 仍负责执行文件监听与回调、访问带原型的对象与属性描述符、处理循环引用和调用异步驱动。原生 Rust 按同步接口使用，不能直接复用 JS 的 Zod 实例、Worker 入口 URL、Promise 或对象原型。

原生 `core.r#async` 提供 `delay`、`withTimeout`、`retry`、`serial`、`parallel`、`debounce` 和 `throttle`。超时结束等待，运行中的回调可继续清理资源。启用 Cache 的 `rate-limit` 特性后，`core.access.createCacheRateLimitStore` 可借用缓存，通过原子比较交换维持窗口期限。

[独占线程](core/src/native/thread.rs) `core.worker.start` 接收带状态的 Rust 闭包。用 `onMessage` 订阅后，`postMessage` 会把参数、请求上下文和语言传到该线程。最多缓存一条待处理消息，满时返回限流错误。`exited()` 查看状态，`terminate()` 等待当前回调结束并返回执行结果。

[测量方法和结果](MEASUREMENTS.md)

## 构建与对照验证

从仓库根目录运行。原生构建需要支持 Rust 2024 的工具链、C 编译器和链接器。演示程序在开发环境运行，会输出 `id: 42`、回滚后 `remaining: 0` 和 CAS 后 `final: 43` 对应的 JSON。

```sh
cargo check --manifest-path rust/Cargo.toml --workspace --all-features --all-targets --locked
cargo fmt --manifest-path rust/Cargo.toml --all --check
cargo clippy --manifest-path rust/Cargo.toml --workspace --all-features --all-targets --locked -- -D warnings
cargo build --manifest-path rust/Cargo.toml --release --locked -p hai-pilot
cargo test --manifest-path rust/Cargo.toml --workspace --all-features --locked
rust/target/release/hai-pilot
```

## 运行时范围

- [Core](core/src/runtime.rs) 的 `string` 使用 UTF-16 计数，`time.formatDate` 接收宿主的本地日期分量，`time.timeAgo` 返回单位与数值。默认特性 `control` 提供环境变量合并、dotenv 编码、可信代理、访问规则、CORS 和固定窗口计数。Node 保留文件监听、YAML、Zod、日志、异步上下文、Intl 和 Web Crypto 互操作。原生 [配置与日志](core/src/native/) 包括 `core.context`、`core.i18n`、`core.logger`、`core.error.toPublic`、`core.sanitize`、`core.typeUtils`、`core.object`、`core.zodValidation` 和 `core.worker.createPool`。跨进程不共享内存。
- [RelDB](reldb/src/providers/mod.rs) 默认启用 `sqlite` 和 `dialects`。可通过 `reldb.schemaColumns(table)` 或事务中的 `tx.schemaColumns(table)` 获取当前连接可见的列名。构造器有 `reldb.createDdl`、`reldb.createJsonOps`、`reldb.createCrud`、`reldb.pagination.normalize`。按需开启 `postgres` 或 `mysql` 后，`reldb.init(client)?` 接管已建立的 `postgres::Client` 或 `mysql::Conn`。只用参数绑定传业务值。原生会话串行，连接池与 SQLite Worker 使用 Node 驱动。原生行值支持整数、浮点、文本、二进制、布尔与 NULL，其他数据库类型请显式转换。[可执行仓储](reldb/src/repository.rs) 通过 `reldb.crud.table(config)?` 获取，分页查询使用 `reldb.sql.queryPage`，结构变更使用 `reldb.ddl`、`reldb.prepareSchema`。手动事务 `reldb.tx.begin()?` 消费句柄提交或回滚，提前释放时自动回滚。事务内使用 `tx.crud()` 和 `tx.ddl()`。
- [Cache](cache/src/runtime.rs) 内存后端支持 `kv`、`hash`、`list`、`set_`、`zset` 和 `lock`。原生单节点 Redis 开启 `redis` 特性，`let service = cache.init(RedisConfig::new(client))?;` 返回独立句柄。操作通过 `service.kv.get("key")?` 等方法调用，最后 `service.close()?`。集群与 Sentinel 开启 `topology`，分别提供 `RedisClusterConfig::new(client)` 和 `RedisSentinelConfig::new(client)`。凭据、TLS 和发现超时由原生客户端设置。游标只适用于同一拓扑、前缀和匹配模式。CAS、锁和重放共用 [Redis 脚本](cache/src/providers/redis/)。
- 每个 crate 以 `lib.rs` 汇集入口，配置、公开类型、运行时和后端分别维护。Node 的 [WASM 桥](bindings/wasm/src/lib.rs) 负责输入输出转换，体积较大的 Node 专用模块在首次使用时解压。浏览器只导入共享工具。框架构建工具通过 pnpm 锁定 Binaryen，浏览器用随包内联的 fflate 解压公共文本模块。应用不执行构建脚本。

框架开发者修改 Rust 后先重建再校验产物。使用相同的 Rust 工具链和 Node 版本复现字节对照。真实驱动测试使用临时 Docker 容器。基准预热三轮，取十三轮中位数。`compare.mjs` 需要本地包含纯 JS 提交 `73e586335`、Git、tar 和已安装的工作区依赖。它在临时目录用相同的配置重建两组包。已有对照产物时，可将三个包的父目录传给 `size.mjs` 和 `bench.mjs`。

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
