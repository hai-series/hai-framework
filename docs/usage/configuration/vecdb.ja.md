# @h-ai/vecdb 設定

[简体中文](vecdb.md) · [English](vecdb.en.md) · [日本語](vecdb.ja.md) · [README](../../../packages/vecdb/README.ja.md)

[最小例](../function/vecdb.ja.md#quick-start) · [API 一覧](../function/vecdb.ja.md#api-reference) · [データ構造](../data/vecdb.ja.md) · [設定項目と担当](#configuration-fields)

<a id="configuration-entry"></a>

## 設定の読み込み

`config/_vecdb.yml` を読み込み、指定した方式を初期化します。距離尺度はコレクション作成前に選びます。既存のコレクションは作成時の尺度を保持します。

<a id="configuration-fields"></a>

## 設定一覧

以下の項目は `config/_vecdb.yml` の最上位に書きます。例えば Qdrant の接続先は `url` に指定します。再起動後に `vecdb.config` で種類と接続先を確認し、認証情報の出力は避けます。

| 項目 | 型と対象 | 必須条件・既定値 | 用途 |
| --- | --- | --- | --- |
| `type` | `lancedb`、`pgvector`、`qdrant`、`chroma` | 必須 | バックエンドを 1 つ選びます。 |
| `metric` | `cosine`、`euclidean`、`dot` | `cosine` | 新規コレクションの既定の距離尺度です。作成時の指定が優先され、既存の尺度は変わりません。 |
| `path` | LanceDB、空でない文字列 | 必須 | ローカルの保存先です。別のマシンの同名ディレクトリとは共有されません。 |
| `url` | pgvector、文字列 | 省略可 | 空でない接続文字列が個別の接続設定に優先します。 |
| `database` | pgvector、空でない文字列 | `url` 指定時も必須 | 検証に必要な DB 名です。URL の DB 名と揃えます。 |
| `host` | pgvector、文字列 | `localhost` | 個別設定時のホスト名。 |
| `port` | pgvector、整数 1〜65535 | `5432` | PostgreSQL ポート。 |
| `user` | pgvector、文字列 | 省略可 | DB ユーザー名。 |
| `password` | pgvector、文字列 | 省略可 | サーバーの非公開環境から渡すパスワード。 |
| `indexType` | pgvector、`hnsw` または `ivfflat` | `hnsw` | 新規コレクションの索引方式。 |
| `tablePrefix` | pgvector、文字列 | `vec_` | コレクション名の前に付けるテーブル名の接頭辞。 |
| `url` | Qdrant、URL | `http://localhost:6333` | HTTP(S) 接続先。 |
| `apiKey` | Qdrant、文字列 | 省略可 | サービスの認証情報。 |
| `url` | Chroma、HTTP(S) オリジン | 省略可 | `path` とホスト、ポートより優先。認証情報、パス接頭辞、クエリ、フラグメントは使用できません。 |
| `path` | Chroma、文字列 | 省略可 | `url` がなくパスがある場合、ローカルサービスを起動してこのディレクトリに保存します。 |
| `host` | Chroma、文字列 | `localhost` | URL 省略時のホスト。 |
| `port` | Chroma、整数 1〜65535 | `8000` | URL 省略時のポート。 |
| `apiKey` | Chroma、空白を除く表示可能な ASCII 文字 | 省略可 | Bearer トークン。空文字列なら送信しません。 |
| `serverCommand` | Chroma、文字列 | `chroma` | ローカルサービスの起動コマンド。 |
| `startupTimeout` | Chroma、正の整数、ミリ秒 | `30000` | ローカル起動の待ち時間の上限。 |

<a id="operation-logging"></a>

### 操作ログ

すべてのバックエンドに共通の設定です。有効にした操作の要約は `debug` レベルで出力し、[Core のログレベル](core.ja.md#アプリのログ出力)でフィルターします。

| 設定項目 | 型 | 必須または既定値 | 用途 |
| --- | --- | --- | --- |
| `operationLog` | オブジェクト | 省略可 | 省略すると通常操作の要約を出力しません。 |
| `operationLog.read` | 真偽値 | `false` | コレクションの照会やベクトル検索などの読み取りを記録します。 |
| `operationLog.write` | 真偽値 | `false` | コレクションの変更やベクトルの書き込み・削除を記録します。 |
| `operationLog.maxLength` | 非負整数 | `1000` | 安全な要約の最大文字数です。`0` で要約を省略します。 |

<a id="configuration-examples"></a>

## 設定例

```yaml schema=@h-ai/vecdb:VecdbConfigSchema
type: lancedb
path: ./data/vectors
```

### 複数の API から Qdrant を共有する

`config/_vecdb.yml` に記述します。同じベクトルを検索する各インスタンスは同じサービスへ接続します。API キーはサーバーの非公開環境変数で渡します。コレクション名、次元数、距離の種類は作成時に指定します。

```yaml schema=@h-ai/vecdb:VecdbConfigSchema
type: qdrant
url: https://vectors.example.com
apiKey: ${HAI_VECDB_APIKEY}
```

### pgvector を導入済みの PostgreSQL を使う

DB 管理者が pgvector 拡張を導入した後、`knowledge` データベースへ接続します。この例では HNSW を使います。設定を変えても既存コレクションのインデックスは自動で再作成されません。

```yaml schema=@h-ai/vecdb:VecdbConfigSchema
type: pgvector
host: postgres.internal
port: 5432
database: knowledge
user: knowledge_app
password: ${HAI_VECDB_PASSWORD}
indexType: hnsw
```

<a id="pgvector-schema"></a>

#### コレクションを配置する PostgreSQL スキーマを選ぶ

pgvector は PostgreSQL の現在のスキーマにコレクションのテーブルを作成します。読み取り、書き込み、削除は `search_path` の順にテーブル名を解決します。一覧には、このパスで参照でき、現在のロールにアクセス権があるテーブルが表示されます。コレクションを共有するインスタンスでは同じ `search_path` を使います。アプリのロールで `SHOW search_path` を実行して順序を確認し、`vecdb.collection.list()` で想定したコレクションが表示されることを確認します。[PostgreSQL のスキーマ検索パス](https://www.postgresql.org/docs/17/ddl-schemas.html#DDL-SCHEMAS-PATH)を参照してください。

`tablePrefix` はテーブル名の接頭辞です。アンダースコアとパーセント記号は通常の文字として扱います。連結したテーブル名は データベースの文字エンコーディングでバイト数を検証します。サーバー設定の `max_identifier_length`（通常は 63 バイト）を超えると `CONFIG_ERROR` が返ります。[PostgreSQL の識別子](https://www.postgresql.org/docs/17/sql-syntax-lexical.html#SQL-SYNTAX-IDENTIFIERS)を参照してください。

既存のコレクションの距離尺度は `vecdb.collection.info()` で確認します。pgvector は `vector` 列のコメント `hai.vecdb.metric=<metric>` から距離尺度を読み取ります。有効なコメントがない場合、コレクション情報の取得とベクトル検索は `CONFIG_ERROR` を返します。

<a id="chroma-server"></a>

### Chroma サーバーへ接続する

別途稼働する Chroma サービスに接続します。`insert` と `upsert` はどちらも文書と一緒に有効なメタデータキーを保存します。コレクション情報の取得と検索は、Chroma のネイティブインデックス定義に記録された距離尺度を使います。コレクションのメタデータだけに距離尺度がある場合、どちらも `CONFIG_ERROR` を返します。サーバーには配列型のメタデータと、`$contains` および `$not_contains` による絞り込みが必要です。Chroma 1.5.5 で検証済みです。接続後、[メタデータの置き換え例](../function/vecdb.ja.md#chroma-metadata-replacement)に沿ってテスト用文書を書き込み、更新して検索します。削除したキーを古い値で絞り込んでも一致しないことを確認します。

```yaml schema=@h-ai/vecdb:VecdbConfigSchema
type: chroma
url: http://chroma.internal:8000
```
