# @h-ai/core 設定

[简体中文](core.md) · [English](core.en.md) · [日本語](core.ja.md) · [README](../../../packages/core/README.ja.md)

[最小例](../function/core.ja.md#quick-start) · [API 一覧](../function/core.ja.md#api-reference) · [データ構造](../data/core.ja.md) · [設定項目と担当](#configuration-fields)

<a id="core-の設定"></a>

[設定 API](../function/core.ja.md#config-api)

`core.tracing` は W3C コンテキストを伝播します。Node の `core.telemetry.init()` は `_core.yml` の OTLP 設定を使います。終了時に `core.telemetry.close()` を呼びます。 [OpenTelemetry でサービス間の要求を追跡する](../operations/tracing.ja.md)

```yaml
tracing:
  traceHeader: X-Correlation-Id
  compatTraceHeaders: [X-Gateway-Id]
  propagateHeaders:
    - header: X-Region
      aliases: [X-Area]
      maxLength: 16
      allowedValues: [east, west]
      spanAttribute: app.region
telemetry:
  enabled: true
  serviceName: orders
  protocol: http/protobuf
  sampleRatio: 0.1
```

<a id="configuration-entry"></a>

## 設定の読み込み

Node の起動時に `core.init({ configDir: './config' })` を実行すると、`config/_core.yml` が読み込まれます。検証に通った値は `core` という名前で取得できます。たとえば `HAI_CORE_NAME` で YAML の名前を上書きできます。

<a id="configuration-fields"></a>

## 設定一覧

### アプリの設定

| 設定              | 既定値                       | 動作                                                                                                                     |
| ----------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `name`            | `"hai Admin"`                | ページや起動ログに表示するアプリ名                                                                                       |
| `version`         | `"0.1.0"`                    | アプリが表示・報告するバージョン。ビルド対象のパッケージバージョンは `package.json` で指定                               |
| `env`             | `"development"`              | 実行環境の情報。`production`、`test`、`staging` も指定できます。`NODE_ENV` はプロセスの起動時に別途設定                  |
| `defaultLocale`   | `"zh-CN"`                    | `core.i18n.setGlobalLocale()` に渡して Core のメッセージ言語を選択                                                       |
| `logging`         | 省略時は現在のログ設定を保持 | オブジェクトを指定するとその設定が反映されます。新規プロセスは `info` と `pretty` で開始                                 |
| `logging.level`   | `"info"`                     | 最低出力レベル。`trace`、`debug`、`info`、`warn`、`error`、`fatal` から選択                                              |
| `logging.format`  | `"pretty"`                   | 端末向け形式。Node で `pino-pretty` が利用できない場合は JSON で出力します。行単位で収集するときは `json` を指定できます |
| `logging.context` | 任意                         | サービス名など、すべてのログに共通で追加する項目                                                                         |
| `logging.redact`  | `[]`                         | 追加で隠すログ項目のパス。`*` は一階層に一致します。既知の認証情報は常に隠されます                                       |

<a id="request-access"></a>

### HTTP リクエストのアクセス制御

Serv では `config/_serv.yml` の `http.access`、SvelteKit では `config/_kit.yml` の `http.access` に設定します。サービスが HTTP アプリやリクエストハンドラーを作るとき、Core の機能でルールを確認します。`_core.yml` は `access` や `global` を受け付けません。

`access` を省略するか `false` にするとアクセスルールは無効です。有効にするには `access` に `global` または `rules` を書きます。別ファイルを使う場合は `access.file` で指定し、ファイルの最上位に `global` または `rules` を書きます。起動時に作業ディレクトリから相対パスを解決して読み込みます。上限は 1 MiB です。

<a id="request-policy-fields"></a>

| ホストの設定パス | 既定値 | 制約と用途 |
| --- | --- | --- |
| `http.access` | `false` | 省略可。インラインと別ファイルは排他。別ファイルの最上位に `global`、`rules` を置きます。 |
| `http.access.file` | — | 別ファイル使用時は必須。`.yml` または `.yaml`、前後の空白を除いて 1〜4096 文字。作業ディレクトリを基準に起動時に一度読み込み、最大 1 MiB。 |
| `http.access.global` | — | 任意の共通条件。ヘルスチェックを含むすべてのリクエストが対象です。 |
| `http.access.rules` | `[]` | 最大 1000 件。共通条件と一致したすべてのルールを満たす必要があります。 |
| `http.access.rules[].id` | — | ログ用の一意な ID が必須。英数字、下線、ドット、ハイフンで 1〜64 文字。 |
| `http.access.rules[].paths` | — | 配備先の接頭辞を含む絶対パスが 1〜100 件必要。各 1〜2048 文字、クエリは除外。末尾の `/**` は自身と配下に一致します。 |
| `http.access.rules[].methods` | `[]` | 最大 9 件。空ならすべてに一致。`GET` に `HEAD` は含まれません。 `GET`, `HEAD`, `POST`, `PUT`, `PATCH`, `DELETE`, `OPTIONS`, `CONNECT`, `TRACE` |
| `http.access.rules[].encryption` | — | 省略時はホスト設定を継承。`required` はリクエスト暗号化を要求し、`disabled` は通常の HTTP 形式を使用。本番は HTTPS を使用します。同じパスとメソッドで指定が競合すると初期化に失敗します。 |

次の条件は共通設定と個別ルールの両方で使えます。

| 共通パス | ルール別のパス | 既定値 | 制約と用途 |
| --- | --- | --- | --- |
| `http.access.global.allowIps` | `http.access.rules[].allowIps` | `[]` | IPv4、IPv6、CIDR を最大 1000 件指定。空でなければ該当するアドレスのみ許可。 |
| `http.access.global.denyIps` | `http.access.rules[].denyIps` | `[]` | アドレスまたは CIDR を最大 1000 件指定。拒否を優先。 |
| `http.access.global.timezone` | `http.access.rules[].timezone` | `"UTC"` | サーバー時刻と `Asia/Tokyo` などの IANA タイムゾーンを使用。 |
| `http.access.global.windows` | `http.access.rules[].windows` | `[]` | 許可する時間帯は最大 100 件。空なら終日許可。 |
| `http.access.global.windows[].days` | `http.access.rules[].windows[].days` | — | 各時間帯に 1〜7 件必須。月曜が 1、日曜が 7。日をまたぐ場合は開始日を指定。 |
| `http.access.global.windows[].start` | `http.access.rules[].windows[].start` | — | 必須、24 時間制の `HH:mm`。開始時刻を含む。 |
| `http.access.global.windows[].end` | `http.access.rules[].windows[].end` | — | 必須の `HH:mm`、終了時刻は含まない。開始より早ければ翌日扱い（例 `22:00` から翌 `02:00`）。開始と同じ時刻は不可。 |

<a id="configuration-examples"></a>

## 設定例

### アプリのログ出力

```yaml schema=@h-ai/core:CoreConfigSchema
name: Orders
defaultLocale: ja-JP
logging:
  level: warn
  format: json
  redact: [customer.email]
```

この例では警告以上を JSON で出力し、メールアドレスを隠します。`format` を省略すると `pretty` になります。`core.init()` に直接渡したログ設定は YAML より優先されます。設定変更後はアプリを再起動するか、ログ設定を明示的に反映します。`core.config.reload()` は保存済みの設定を更新します。

### HTTP ポリシーの設定例

```yaml schema=@h-ai/serv:ServConfigSchema
http:
  access:
    global:
      allowIps: [192.0.2.0/24]
      denyIps: [192.0.2.7]
    rules:
      - id: orders-hours
        paths: [/api/v1/orders/**]
        timezone: Asia/Shanghai
        windows:
          - days: [1, 2, 3, 4, 5]
            start: '09:00'
            end: '18:00'
```

`global` はヘルスチェックを含め、サービスが受け付けるすべてのリクエストに適用されます。この例では、許可ネットワーク内の `192.0.2.7` も拒否されます。`192.0.2.10` から注文パスにアクセスする場合は、平日の時間条件にも従います。18:00 ちょうどで許可時間が終わります。SvelteKit では `_kit.yml` にも同じ `http.access` ブロックを指定します。

#### SvelteKit のリクエストを営業時間に制限する

時間帯の設定は `config/_kit.yml` の `http.access`に書きます。この例では、上海時間の平日 09:00 から 18:00 になるまで、SvelteKit のハンドラーに届いたリクエストを許可します。対象を API に限定するにはパスルールに設定し、ログイン画面へのアクセスを妨げないようにします。

```yaml schema=@h-ai/kit:KitConfigSchema
http:
  access:
    global:
      timezone: Asia/Shanghai
      windows:
        - days: [1, 2, 3, 4, 5]
          start: '09:00'
          end: '18:00'
```

#### 別ファイルにポリシーを保存する

次の内容を `config/security/request-access.yml` に保存します。

```yaml schema=@h-ai/core:RequestAccessPolicySchema
global:
  denyIps: [192.0.2.7]
```

Serv では `config/_serv.yml` から参照します。

```yaml schema=@h-ai/serv:ServConfigSchema
http:
  access:
    file: ./config/security/request-access.yml
```

SvelteKit では `config/_kit.yml` から参照します。

```yaml schema=@h-ai/kit:KitConfigSchema
http:
  access:
    file: ./config/security/request-access.yml
```

`file` を使う場合はすべてのルールを参照先に書きます。別の Node HTTP フレームワークでは、起動時に `core.access.createRequestCheck({ file: './config/security/request-access.yml' })` を呼び出します。返された関数にリクエストのパス、メソッド、確認済みのクライアント IP を渡します。

ルール保存後にバックエンドを再起動します。リバースプロキシや別ファイルの詳しい手順は[リクエストアクセスガイド](request-access.ja.md)（中国語）を参照してください。
