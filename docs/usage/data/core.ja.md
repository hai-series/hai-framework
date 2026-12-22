# @h-ai/core データ構造

[简体中文](core.md) · [English](core.en.md) · [日本語](core.ja.md) · [README](../../../packages/core/README.ja.md)

[最小例](../function/core.ja.md#quick-start) · [API 一覧](../function/core.ja.md#api-reference) · [設定](../configuration/core.ja.md)

<a id="core-のデータ"></a>

サービスへのリクエストでは、読み込んだ設定、共通の追跡情報、操作結果を使用します。Core はこれらをプロセス内で管理し、ログの出力先はログバックエンドが決めます。

<a id="runtime-data"></a>

## プロセス内データ

Core は以下のデータを実行中のプロセスのメモリに保持します。データベースのテーブルや Redis のキー、ディスクキャッシュは作成しません。Node プロセスごとに必要な設定を読み込みます。

| データ               | 内容                                                                                                              |
| -------------------- | ----------------------------------------------------------------------------------------------------------------- |
| 読み込み済み設定     | `core` などの名前で保存され、`core.config.get('core')` で取得します。検証時に補われる既定値はスキーマで決まります |
| ログ                 | レベル、時刻、関連情報。出力と保持期間はログのバックエンドが決めます                                              |
| モジュールの実行状態 | アプリが起動したモジュール、依存関係、現在の状態。新しいプロセスでは改めて起動します                              |
| リクエストと処理結果 | 同じリクエスト内で共有する追跡情報と、処理が返す成功値またはエラー                                                |

<a id="example-data"></a>

### 成功結果

呼び出し側が成功後のデータを読むための値です。

```json
{
  "success": true,
  "data": {
    "id": "order-42",
    "status": "created"
  }
}
```

order-42 の作成が成功し、data に結果が入っています。

### 失敗結果

失敗時に処理停止や通知を判断する値です。

```json
{
  "success": false,
  "error": {
    "code": "hai:core:001",
    "message": "Example failure",
    "httpStatus": 500
  }
}
```

success が false なら error を読みます。message は説明用で、実際には翻訳済みの文言を使います。

### このプロセスが読み込んだ設定

検証済み設定をメモリから読むための値です。

```json
{
  "name": "Orders",
  "env": "development",
  "defaultLocale": "zh-CN"
}
```

core 設定の一部で、再読込はアプリが管理し、他プロセスとは自動共有しません。

### 追跡できるログ1件

出来事と関連するリクエスト番号を記録します。

```json
{
  "timestamp": 1794873600000,
  "level": "info",
  "message": "Order created",
  "context": {
    "requestId": "request-42"
  }
}
```

注文の作成を記録したログです。`timestamp` は Unix ミリ秒で、2026-11-17 00:00 UTC を表します。`request-42` で同じリクエストのほかのログを探せます。ファイルに保存するかどうかはログの出力先設定で決まります。

### 1回のリクエストで共有する追跡情報

複数手順で同じ追跡番号を使います。

```json
{
  "requestId": "request-42",
  "scopeId": "team-1",
  "userId": "user-42"
}
```

team-1 の user-42 で、令牌を含まず、この情報自体は操作を許可しません。

### アプリの依存が起動済みか

順に開始・逆順に終了し、未準備の利用を防ぎます。

```json
{
  "isInitialized": true
}
```

JSON には起動済み状態だけを示し、関数や DB 永続状態ではありません。

### ワーカープールと終了状態

タスクと応答は同一プロセスのプールに属します。所有者が閉じると待機中と実行中の処理が解放されます。以下はブラウザーの専用スレッドを所有者が停止したときの終了結果です。Node ではスレッドの終了コードが `code`、スレッドのエラーがある場合は `error` に入ります。

```json
{
  "code": 0
}
```

<a id="http-session"></a>

### リクエストのセッション

[`core.auth.verifySession`](../function/core.ja.md#auth-api) は検証後に `HttpSession` を `data` に入れます。文字列 `userId` と文字列配列 `roles`、`permissions` は必須です。文字列 `username`、`displayName`、`avatarUrl` は任意です。拡張項目を格納する任意の `data` からは直下の `_tokenPair` が除かれます。検証関数が 4xx を返すと成功結果の `data` は `undefined` になります。

```json
{
  "userId": "user-7",
  "roles": ["operator"],
  "permissions": ["orders:*"],
  "data": { "department": "fulfillment" }
}
```
