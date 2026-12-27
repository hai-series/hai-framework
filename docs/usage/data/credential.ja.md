# @h-ai/credential データ構造

[简体中文](credential.md) · [English](credential.en.md) · [日本語](credential.ja.md) · [README](../../../packages/credential/README.ja.md)

[最小例](../function/credential.ja.md#quick-start) · [API 一覧](../function/credential.ja.md#api-reference) · [設定](../configuration/credential.ja.md)

[保存例](#record-example) · [payload のバイト配置](#payload) · [追加認証データ](#payload-aad) · [ページ取得結果](#list-response) · [鍵の参照数](#key-usage-result) · [既存の版の再暗号化](#reencryption-result)

レポート用データベースの読み取り専用アカウント `reports` を例にします。`credential.create` は 1 トランザクションで親行と初版を作成し、`credential.rotate` は同じ ID に新しい版を追加します。`credential.list` はメタデータだけを取得します。`credential.use` は利用範囲を確認してから対象の版を復号します。

`CredentialValueSchema` は `hai_credential_versions.payload` に暗号化して保存する前の `value` 全体を定義します。検索と検証のため `value.type` は `hai_credentials.kind` にも保存します。ユーザー名、クライアント ID、秘密鍵に平文の専用列はありません。

<a id="database"></a>

## データベース

`credential.init` は [RelDB](reldb.ja.md) を使って 2 テーブルを用意します。SQL 既定値の「—」は明示的な既定値がないことを示します。

| テーブル | 用途 |
| --- | --- |
| [`hai_credentials`](#table-hai-credentials) | 認証情報の型、利用範囲、許可状態を保存します。 |
| [`hai_credential_versions`](#table-hai-credential-versions) | 暗号化した内容、鍵 ID、有効期間をバージョンごとに保存します。 |

<a id="table-hai-credentials"></a>

### `hai_credentials`

業務レコードから固定の `id` を参照します。作成時にアプリが有効化と利用許可のフラグを設定します。

| 項目 | 型 | NULL | SQL 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `id` | `VARCHAR(96)` | 不可 | — | アプリが参照する不変の主キー。 | `reports` |
| `name` | `VARCHAR(120)` | 不可 | — | 管理画面での表示名。 | `Reports` |
| `service` | `VARCHAR(96)` | 不可 | — | 呼び出し元が指定するサービス識別子。 | `postgresql` |
| `target` | `TEXT` | 不可 | — | 利用時に完全一致が必要な接続先。 | `db.example.org:5432/reports` |
| `purpose` | `VARCHAR(96)` | 不可 | — | 呼び出し元に許可した操作。 | `read` |
| `kind` | `VARCHAR(32)` | 不可 | — | 作成時に `value.type` から取得する認証情報の型。 | `password` |
| `enabled` | `INTEGER` | 不可 | — | 作成時は `1`、無効化すると `0`。 | `1` |
| `authorized` | `INTEGER` | 不可 | — | 作成時は `0`、利用を許可すると `1`。 | `0` |
| `created_at` | `BIGINT` | 不可 | — | 作成日時。Unix ミリ秒。 | `1800000000000` |
| `created_by` | `VARCHAR(255)` | 可 | — | 作成者のユーザー ID。 | `admin-7` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新日時。Unix ミリ秒。 | `1800000000000` |
| `updated_by` | `VARCHAR(255)` | 可 | — | 最終更新者のユーザー ID。 | `admin-7` |

操作者は `core.context.get().userId` から取得し、ユーザー情報がなければ `NULL` になります。有効化、無効化、許可の変更は親行に記録します。ローテーションでは新しい版を追加し、失効時と再暗号化時には該当の版を更新します。いずれも同じトランザクションで親行を更新します。一覧取得や利用では更新しません。

<a id="write-locks"></a>

ローテーション、失効処理、再暗号化では、書き込み権を確保してから各版を読み取ります。SQLite では、対象が 0 行の更新を先に実行し、別の接続が書き込みロックを解放するまで待ちます。これにより、古いスナップショットから書き込みに切り替える際の競合を防ぎます。PostgreSQL と MySQL では対象の親レコードを主キー順にロックします。ロック待ちがタイムアウトすると失敗を返し、自動で再実行はしません。

<a id="record-example"></a>

#### 例 · レポート用の読み取り専用アカウントを登録する

次の 2 行は SQLite で `credential.create` を 1 回実行した結果です。パスワードにはデモ用の文字列 `<demo>` を使いました。`CredentialValueSchema` で `value` を検証し、`JSON.stringify(value)` で直列化します。次の 1 行が暗号化前の JSON 全体で、UTF-8 で **59 バイト**です。

```text
{"type":"password","username":"reader","password":"<demo>"}
```

親行は表示用の情報と利用範囲を保持します。版の行は `credential_id = reports` で親の `id` に対応し、`version = 1` が今回の書き込みを識別します。以下は許可前の記録です。

```json
{
  "id": "reports",
  "name": "Reports",
  "service": "postgresql",
  "target": "db.example.org:5432/reports",
  "purpose": "read",
  "kind": "password",
  "enabled": 1,
  "authorized": 0,
  "created_at": 1800000000000,
  "created_by": "admin-7",
  "updated_at": 1800000000000,
  "updated_by": "admin-7"
}
```

<a id="table-hai-credential-versions"></a>

### `hai_credential_versions`

複合主キーは `(credential_id, version)`、外部キー `credential_id` は `hai_credentials.id` を参照します。時刻列は Unix ミリ秒です。親行を削除すると各バージョンも削除されます。失効時には時刻と操作者を記録し、履歴は残します。

インデックス `hai_credential_versions_key_idx (key_id, credential_id, version)` を使って鍵の参照数を集計し、認証情報 ID と版番号の順に次のバッチを選びます。

| 項目 | 型 | NULL | SQL 既定値 | 用途 | 例 |
| --- | --- | --- | --- | --- | --- |
| `credential_id` | `VARCHAR(96)` | 不可 | — | 参照先の認証情報の主キー。 | `reports` |
| `version` | `INTEGER` | 不可 | — | `1` から始まり更新ごとに増える番号。 | `1` |
| `key_id` | `VARCHAR(96)` | 不可 | — | 暗号化時に使用し、読み取り時に選択する鍵の ID。 | `v1` |
| `payload` | `TEXT` | 不可 | — | IV、認証タグ、暗号文全体の Base64 表現。MySQL では `MEDIUMTEXT` を使用します。 | [保存例とバイト配置](#payload) |
| `valid_from` | `BIGINT` | 不可 | — | 利用開始時刻。 | `1800000000000` |
| `expires_at` | `BIGINT` | 可 | — | 有効期限。`NULL` は無期限。 | `NULL` |
| `revoked_at` | `BIGINT` | 可 | — | 失効処理の時刻。`NULL` は未失効。 | `NULL` |
| `created_at` | `BIGINT` | 不可 | — | 作成日時。Unix ミリ秒。 | `1800000000000` |
| `created_by` | `VARCHAR(255)` | 可 | — | 作成者のユーザー ID。 | `admin-7` |
| `updated_at` | `BIGINT` | 不可 | — | 最終更新日時。Unix ミリ秒。 | `1800000000000` |
| `updated_by` | `VARCHAR(255)` | 可 | — | 最終更新者のユーザー ID。 | `admin-7` |

<a id="example-credential-version"></a>

#### 例 · レポート用パスワードの初版を保存する

```json
{
  "credential_id": "reports",
  "version": 1,
  "key_id": "v1",
  "payload": "vTsV0BbK2HIc4QLEbwSDYQkjkL9jRfWeXPJWjvSppEoU8QHfedjPfy/8VJu/N7TIMzh/BhucpmBzWeo8FFiyYs5b7S4QahoU9nlFftFBdi54+gSc+/UW",
  "valid_from": 1800000000000,
  "expires_at": null,
  "revoked_at": null,
  "created_at": 1800000000000,
  "created_by": "admin-7",
  "updated_at": 1800000000000,
  "updated_by": "admin-7"
}
```

`version: 1` はパスワードの初版、`key_id: "v1"` は暗号化・復号に使う `keys.v1` を示します。パスワードを更新して第 2 版になっても、書き込み鍵が同じなら `key_id` は `v1` のままです。

[`credential.reencrypt`](../function/credential.ja.md#reencrypt) でこの行を `v2` に変更しても、`credential_id = reports` と `version = 1` は変わりません。IV、認証タグ、暗号文を再生成して `payload` を置き換え、`key_id = v2` を設定し、この行と親行の `updated_at`、`updated_by` を更新します。作成情報、有効期間、失効日時、利用許可を維持します。

<a id="payload"></a>

#### `hai_credential_versions.payload` の内容

モジュールは AES-256-GCM で暗号化し、次の 3 つを順につなげ、1 つの Base64 文字列として保存します。**各部分の処理はモジュールが行います。設定するのは[鍵と ID](../configuration/credential.ja.md#first-key)だけです。**

上の `reader` の例では、116 文字をデコードすると 87 バイトになります。

| 内容 | この例のサイズ | 用途 |
| --- | --- | --- |
| 初期化ベクトル（IV） | 先頭の 12 バイト | 保存のたびに生成する乱数です。同じパスワードを 2 回保存しても暗号文が変わります。 |
| 認証タグ（authTag） | 次の 16 バイト | 鍵が一致し、データに変更がないことを確認します。例えば有効期限を直接書き換えると検証に失敗します。 |
| 暗号文（ciphertext） | 残りの 59 バイト | [元の JSON](#record-example) を暗号化したデータです。長さは `value` によって変わります。 |

Base64 をデコードして得られるのはこの 3 つのデータだけです。ユーザー名とパスワードの復元には、この版の `key_id` に対応する鍵が必要です。[Node.js の認証付き復号](https://nodejs.org/api/crypto.html#deciphersetauthtagbuffer)を参照してください。

<a id="payload-aad"></a>

#### 認証タグで併せて検証する列

次の 8 項目を固定順で配列に入れ、`JSON.stringify` で直列化して UTF-8 に変換します。AES-256-GCM に追加認証データ（AAD）として渡します。AAD は両テーブルの列から再構成でき、`payload` の領域は使いません。

| 添字 | 取得元 | 列の順序 |
| --- | --- | --- |
| `0–3` | `hai_credentials` | `id`, `service`, `target`, `purpose` |
| `4–7` | `hai_credential_versions` | `version`, `key_id`, `valid_from`, `expires_at` |

実際の UTF-8 テキストです。版と時刻は JSON 数値で、期限の省略時は `null` を保持します。

```text
["reports","postgresql","db.example.org:5432/reports","read",1,"v1",1800000000000,null]
```

認証後に JSON を解析し、`CredentialValueSchema` と `value.type === hai_credentials.kind` を確認します。鍵の欠落、認証失敗、型の不一致の場合、`credential.use` は `HaiCredentialError.UNAVAILABLE` を返し、コールバックを呼び出しません。例の一時鍵は破棄済みです。一覧と管理 API は `payload` を返しません。

<a id="credential-value"></a>

#### `CredentialValueSchema`

ここでの項目は復号済みの `value` を表します。全型で[同じバイナリ配置](#payload)を使います。表には `type` 以外の項目を記載します。

| type | 暗号化するフィールド |
| --- | --- |
| `password` | `username`, `password` |
| `usernameToken` | `username`, `token` |
| `token` | `token` |
| `clientSecret` | `clientId`, `clientSecret` |
| `key` | `key` |
| `keyPair` | `privateKey`, `publicKey?`, `passphrase?` |

`?` は省略可能な項目です。どの型も `type` が必須で、余分な項目は受け付けません。`username` と `clientId` は 1～1024 文字、他の内容は 1～16384 文字です。他の 5 種類では山括弧で値を伏せています。

```json
[
  {
    "type": "usernameToken",
    "username": "bot",
    "token": "<token>"
  },
  {
    "type": "token",
    "token": "<token>"
  },
  {
    "type": "clientSecret",
    "clientId": "reports-app",
    "clientSecret": "<secret>"
  },
  {
    "type": "key",
    "key": "<key>"
  },
  {
    "type": "keyPair",
    "privateKey": "<private>",
    "publicKey": "<public>",
    "passphrase": "<passphrase>"
  }
]
```

<a id="file-and-runtime-data"></a>

## ファイルと実行時データ

サーバーは[認証情報の設定](../configuration/credential.ja.md#configuration-fields)から鍵を読み込み、`credential.close` でプロセス内の参照を解放します。独自のキャッシュやデータファイルはありません。

<a id="public-responses"></a>

## 公開 API の応答

<a id="list-response"></a>

### 認証情報をページ単位で取得する · `credential.list`

利用を許可した後の [ページ検索](../function/credential.ja.md#list) の例です。整数のフラグは真偽値になり、時刻は Unix ミリ秒です。

検索条件

```json schema=@h-ai/credential:ListCredentialsSchema
{
  "id": "reports",
  "page": 1,
  "pageSize": 20
}
```

応答の `result.data`

```json
{
  "items": [
    {
      "id": "reports",
      "name": "Reports",
      "service": "postgresql",
      "target": "db.example.org:5432/reports",
      "purpose": "read",
      "type": "password",
      "enabled": true,
      "authorized": true,
      "createdAt": 1800000000000,
      "createdBy": "admin-7",
      "updatedAt": 1800000060000,
      "updatedBy": "admin-9",
      "versions": [
        {
          "version": 1,
          "keyId": "v1",
          "createdAt": 1800000000000,
          "createdBy": "admin-7",
          "updatedAt": 1800000000000,
          "updatedBy": "admin-7",
          "validFrom": 1800000000000,
          "expiresAt": null,
          "revokedAt": null
        }
      ]
    }
  ],
  "total": 1,
  "page": 1,
  "pageSize": 20
}
```

この例では `admin-7` が作成し、1 分後に `admin-9` が利用を許可しました。親行の `updatedBy` は `admin-9` に変わります。許可の変更で暗号文は変わらないため、第 1 版は `admin-7` のままです。

`items` は現在のページ、`total` は該当する認証情報の件数です。`versions` は版番号の降順で、先頭は予約中の場合があります。`use` のコールバックは復号済み `value` と選択した版番号を受け取り、業務結果だけを返します。

<a id="key-usage-result"></a>

### 鍵の参照数 · `credential.keyUsage`

[`credential.keyUsage()`](../function/credential.ja.md#key-usage) の成功時の `data` は次の配列です。各要素の型は `CredentialKeyUsage` です。

```json
[
  { "keyId": "v2", "active": true, "configured": true, "credentialCount": 65, "versionCount": 80 },
  { "keyId": "v0", "active": false, "configured": true, "credentialCount": 0, "versionCount": 0 },
  { "keyId": "v1", "active": false, "configured": true, "credentialCount": 120, "versionCount": 230 },
  { "keyId": "v3", "active": false, "configured": false, "credentialCount": 3, "versionCount": 7 }
]
```

`keyId` は鍵の ID、`active` は現在の書き込み鍵、`configured` は読み込み済みかどうかを示します。`credentialCount` は鍵ごとに重複を除いた認証情報の件数、`versionCount` はすべての版の件数です。`v1` は認証情報 120 件の 230 版で使われ、`v0` は未使用、`v3` は未設定です。同じ認証情報が版ごとに異なる鍵を使うことがあるため、各行の認証情報数を足しても全体の件数にはなりません。

<a id="reencryption-result"></a>

### 再暗号化の進捗 · `credential.reencrypt`

230 件の版が `v1` を使用し、書き込み鍵は `v2` とします。`credential.reencrypt({ fromKeyId: 'v1', batchSize: 100 })` が成功すると、`data` に次の `CredentialReencryptionResult` が入ります。

```json
{
  "fromKeyId": "v1",
  "toKeyId": "v2",
  "processed": 100,
  "remaining": 130
}
```

`fromKeyId` と `toKeyId` は元の鍵と新しい鍵の ID です。`processed` は今回コミットした版の件数、`remaining` は旧鍵を参照する版の残数です。同じ認証情報の 3 つの版は 3 件と数えます。このバッチの実行前に件数だけ確認すると、それぞれ `0` と `230` になります。認証情報の値、暗号文、鍵は返しません。
