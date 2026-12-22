# Core、RelDB、Cache の Rust 試験実装

[简体中文](README.md) · [English](README.en.md) · [日本語](README.ja.md)

既存アプリは `@h-ai/*` のインポート、設定、ビルドコマンドをそのまま使えます。npm パッケージにはコンパイル済み WebAssembly が含まれ、Cargo や別のバインディングは不要です。移行済み処理に JS の代替実装はありません。同期コンパイルを許可する環境が必要です。ロールバック時は検証済みの以前のアプリを復元してください。Rust は既存のテーブルとキャッシュ形式を使い、接続とメモリを独立管理します。

## Rust からの利用

3 つのクレートはローカルパスで参照し、crates.io には公開していません。[構成例](pilot/Cargo.toml) と [実行例](pilot/src/main.rs) を参照してください。外部から使う場合は `hai-core`、`hai-reldb`、`hai-cache` の `path` に本リポジトリの `rust/core`、`rust/reldb`、`rust/cache` を指定し、既定の機能を有効にします。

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

| 入口                      | 対応範囲と相違点                                                                                                                                                                                                                                                                                                        |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [core](core/src/lib.rs)   | 既定の機能は `control` と `native` です。各ツールは直接使えます。必要に応じて `core.init(CoreOptions)` で設定を読み込み、`core.config` で検証、再読み込み、監視を行えます。                                                                                                                                             |
| [reldb](reldb/src/lib.rs) | 識別子の処理と SQLite の `init`、[sql.get/query/execute/batch](reldb/src/sql.rs)、`tx.wrapResult`、`close`。ファイルでは既定で読み書きと WAL が有効です。`&[SqlValue]` で値を渡し、列名で行を参照します。トランザクション内では渡された `tx` だけを使います。`Err` は業務エラーを保持してロールバックします。           |
| [cache](cache/src/lib.rs) | `init`、[メモリ KV](cache/src/kv.rs)、[keys と scan](cache/src/scan.rs)、`close`、一括操作、カウンター、[期限と条件付き書き込み](cache/src/options.rs)、CAS。JSON の `None` は未登録、`Some(CacheValue::Null)` は保存済みの null です。条件不一致は `Ok(false)` を返します。予約語は `r#type` と `r#match` と書きます。 |

呼び出しは同期式です。`HaiResult<T>` は `Result<T, HaiError>` です。`?` で失敗を伝え、`error.code` で原因を判定します。重複は `hai:reldb:007`、不正な SET オプションは `hai:cache:016` です。エラーには `httpStatus` と日中英のメッセージがあります。Node では従来どおり最初に `success` を確認します。

[エラー定義の照合](pilot/src/bin/error_codes.rs)では `HaiCommonError`、`HaiConfigError`、`HaiReldbError`、`HaiCacheError` の公開名、番号、HTTP ステータスを確認します。実際に返されるエラーはドライバーによって異なります。

プロセスごとに SQLite 接続 1 本とメモリストア 1 個を共有します。接続は直列で使用するため、トランザクション内で同じ接続を使う別スレッドの完了を待たないでください。期限切れのキーは次の操作時に削除されます。共有状態が必須の本番環境では SQLite と Memory を拒否します。

## ホストとの連携

ネイティブの `core.array`、`core.auth`、`core.sanitize.isSensitiveKey`、`core.module.createRuntime` は配列、セッション、機密キー判定、依存関係の処理を提供します。Rust では同期クロージャーを使い、Node では非同期のコールバックも利用できます。起動失敗時は逆順で終了し、解放できなかったステップを再試行できます。

`core.config.resolve` は [EnvironmentInput](core/src/resolver.rs) とスカラー解析関数を受け取り、任意の JSON 値を返します。大きな整数は文字列で渡してください。Node は Zod の入力構造と YAML の値を提供し、Rust は分岐、パス、配列の境界とプレースホルダーを処理します。

Rust が共通規則、SQL 生成、共有可能な状態を管理します。JS ブリッジは接続プール、オブジェクトの参照、非同期コンテキスト、Promise、ドライバー、Zod、Web Crypto を扱います。ネイティブの設定には JSON 値と Rust の検証関数を使います。ファイルの変更時刻とサイズを 100 ms 間隔で確認します。コンテキストはスレッド単位で、プールへの投入時に複製します。

設定ファイルの順序、ログ設定の適用条件、監視間隔、Redis のバッチ境界、リポジトリの列値の優先順を Rust が決定します。ファイル監視、コールバック、プロパティ記述子、循環参照、非同期ドライバーの呼び出しは TypeScript が扱います。ネイティブ Rust は同期 API を使い、Zod インスタンス、Worker の URL、Promise、JS のプロトタイプは直接利用できません。

ネイティブの `core.r#async` は `delay`、`withTimeout`、`retry`、`serial`、`parallel`、`debounce`、`throttle` に対応します。タイムアウトは待機を終了し、実行中のタスクは後処理を続けられます。Cache の `rate-limit` 機能で `core.access.createCacheRateLimitStore` を使い、原子的な比較交換で期限を維持できます。

[専用スレッド](core/src/native/thread.rs) は `core.worker.start` に渡した状態を持つ Rust クロージャーを実行します。`onMessage` で購読し、`postMessage` で入力、リクエストのコンテキスト、言語を送信します。待機できるメッセージは 1 件で、満杯になるとレート制限エラーを返します。`exited()` で状態を確認し、`terminate()` で実行中の処理の終了と結果を待ちます。

[測定方法と結果（中国語）](MEASUREMENTS.md)

## ビルドと検証

Rust 2024 対応ツールチェーン、C コンパイラ、リンカーを用意し、リポジトリのルートから実行します。開発用の実行例では JSON に ID の 42、ロールバック後の残り 0 行、CAS 後の値 43 が出力されます。

```sh
cargo check --manifest-path rust/Cargo.toml --workspace --all-features --all-targets --locked
cargo fmt --manifest-path rust/Cargo.toml --all --check
cargo clippy --manifest-path rust/Cargo.toml --workspace --all-features --all-targets --locked -- -D warnings
cargo build --manifest-path rust/Cargo.toml --release --locked -p hai-pilot
cargo test --manifest-path rust/Cargo.toml --workspace --all-features --locked
rust/target/release/hai-pilot
```

## 対応範囲

- [Core](core/src/runtime.rs) の `string` は UTF-16 単位で数えます。`time.formatDate` はローカル日時の各要素を受け取り、`time.timeAgo` は単位と数値を返します。既定の `control` は環境変数の統合、dotenv 出力、信頼するプロキシ、アクセス規則、CORS と固定窓のカウンターを提供します。ファイル監視、YAML、Zod、ログ、非同期コンテキスト、Intl と Web Crypto には Node を使用します。 [ネイティブ実装](core/src/native/) は `core.context`、`core.i18n`、`core.logger`、`core.error.toPublic`、`core.sanitize`、`core.typeUtils`、`core.object`、`core.zodValidation`、`core.worker.createPool` を提供します。メモリはプロセス単位です。
- [RelDB](reldb/src/providers/mod.rs) の既定は `sqlite` と `dialects` です。`reldb.schemaColumns(table)` またはトランザクションの `tx.schemaColumns(table)` で現在の接続から見える列名を取得できます。`reldb.createDdl`、`reldb.createJsonOps`、`reldb.createCrud`、`reldb.pagination.normalize` を利用できます。`postgres` または `mysql` を有効にすると、接続済みの `postgres::Client` または `mysql::Conn` を `reldb.init(client)?` に渡せます。値はパラメーターで渡します。Rust は直列処理で、プールと SQLite Worker は Node を使用します。整数、浮動小数点、文字列、バイト、真偽値、NULL 以外は明示的に型変換してください。 `reldb.crud.table(config)?` で[リポジトリ](reldb/src/repository.rs)を取得できます。ページングや構造の変更には `reldb.sql.queryPage`、`reldb.ddl`、`reldb.prepareSchema` を使います。`reldb.tx.begin()?` のハンドルをコミットまたはロールバックします。途中で破棄すると自動的にロールバックします。トランザクション内では `tx.crud()` と `tx.ddl()` を使います。
- [Cache](cache/src/runtime.rs) はメモリで `kv`、`hash`、`list`、`set_`、`zset`、`lock` を提供します。単一 Redis には `redis` を有効にし、`let service = cache.init(RedisConfig::new(client))?;`、`service.kv.get("key")?`、`service.close()?` の順に使います。`topology` 機能で `RedisClusterConfig::new(client)` と `RedisSentinelConfig::new(client)` を利用できます。認証、TLS、探索のタイムアウトはドライバー側で指定します。カーソルは同じ構成、接頭辞、検索パターンでのみ再利用できます。CAS、ロック、リプレイは [Redis スクリプト](cache/src/providers/redis/)を共有します。
- 各 crate は `lib.rs` に公開 API を集め、設定、型、実行処理、バックエンドを分けます。[WASM ブリッジ](bindings/wasm/src/lib.rs) が型を変換し、大きな Node 専用モジュールは初回利用時に展開します。ブラウザーは共有ツールのみを読み込みます。 フレームワークでは pnpm で固定した Binaryen を使います。ブラウザーは同梱の fflate で共通テキストモジュールを展開します。アプリ側で生成処理は不要です。

Rust を変更したら再ビルドし、同じ Rust と Node のバージョンでバイトを比較します。実ドライバーのテストには一時 Docker コンテナーを使用します。ベンチマークは 3 回の予備実行後に 13 回の中央値を表示します。`compare.mjs` は純粋な JS 版のローカルコミット `73e586335`、Git、tar、インストール済みのワークスペース依存関係を使用し、一時ディレクトリ内で同じ設定で両方をビルドします。ビルド済みの比較対象がある場合は、3 パッケージの親ディレクトリを `size.mjs` と `bench.mjs` に渡せます。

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
