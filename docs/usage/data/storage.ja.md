# @h-ai/storage データ構造

[简体中文](storage.md) · [English](storage.en.md) · [日本語](storage.ja.md) · [README](../../../packages/storage/README.ja.md)

[最小例](../function/storage.ja.md#quick-start) · [API 一覧](../function/storage.ja.md#api-reference) · [設定](../configuration/storage.ja.md)

請求書をアップロードした後、アプリはオブジェクトキーでファイルを再取得し、サイズ、コンテンツタイプ、業務メタデータを確認できます。実データとライフサイクルは選択したバックエンドが管理します。

<a id="object-storage"></a>

## オブジェクトストレージ

オブジェクトは呼び出し側のキーで保存先に置かれます。Storage は SQL テーブルや Redis キーを作成しません。

| フィールド | 型 | 意味 |
| --- | --- | --- |
| `key` | `string` | 業務用のキー。UTF-8 で最大 1024 バイト。S3 の設定上のプレフィックスは取り除かれます。 |
| `size` | `number` | ファイルのバイト数。 |
| `contentType` | `string` | MIME タイプ。アップロード時に指定できます。 |
| `lastModified` | `Date` | 更新日時。S3 のアップロード結果にはアプリが成功応答を受け取った時刻が入ります。 |
| `etag` | `string`、任意 | キャッシュの検証値。ローカルはサイズと更新日時を使用し、S3 はサービスの値を使用します。内容の検証には `storage.checksum` を使います。 |
| `metadata` | `Record<string, string>`、任意 | アップロード時に指定した業務属性。 |

S3 では本文・MIME タイプ・カスタム属性を設定したバケットに保存し、保持期間と旧バージョンはバケット設定で管理します。有効期間を指定したアクセスリンクも生成できます。ローカルファイルと metadata ファイルの場所は下記の例を参照してください。内部の metadata ファイルやアップロードの一時ファイルは業務オブジェクトの一覧に含まれません。

<a id="example-data"></a>

### ファイルの基本情報

`storage.file.head("reports/order-42.txt")` の成功時に `data` から `FileMetadata` を取得できます。以下は一部のフィールドです。

```json
{
  "key": "reports/order-42.txt",
  "size": 5,
  "contentType": "text/plain",
  "lastModified": "2026-11-17T00:00:00.000Z",
  "metadata": {
    "orderId": "order-42"
  }
}
```

このファイルは 5 バイトです。`lastModified` はコードでは `Date`、JSON では UTC 文字列です。

<a id="listing-page"></a>

### ディレクトリの 1 ページ

[`storage.dir.list`](../function/storage.ja.md#directories) に `{ prefix: 'reports/', delimiter: '/', maxKeys: 2 }` を渡します。このファイルと空でないサブディレクトリが 1 つずつある場合、ローカルの `ListResult` は次のようになります。

| フィールド | 型 | 読み方 |
| --- | --- | --- |
| `files` | `FileMetadata[]` | ローカルは拡張子から MIME タイプを推定し、`etag` を省略します。S3 は `application/octet-stream` を返し、`etag` を含む場合があります。どちらも業務属性 `metadata` は省略するため、取得には `head` を使います。 |
| `commonPrefixes` | `string[]` | 区切り文字でまとめたサブパス。ファイルとサブパスの合計が `maxKeys`（1〜1000、既定 1000）の対象です。 |
| `isTruncated` | `boolean` | `true` なら続きがあります。 |
| `nextContinuationToken` | `string`、任意 | 次のページでは保存先、プレフィックス、区切り文字を変えずにこの値を `continuationToken` に渡します。 |

```json
{
  "files": [
    {
      "key": "reports/order-42.txt",
      "size": 5,
      "contentType": "text/plain",
      "lastModified": "2026-11-17T00:00:00.000Z"
    }
  ],
  "commonPrefixes": ["reports/2026/"],
  "isTruncated": false
}
```

### 一度の読み取りで開いたオブジェクト

`StorageFileRead` はサーバーで一度の読み取りによって取得します。`reports/order-42.txt` では、`metadata` が上記の 5 バイトのテキストファイルを示し、`stream` から同じオブジェクトの本文を取得できます。アプリは MIME タイプの検証や応答ヘッダーの作成にメタデータを使います。読み取りを終えた場合や本文を読み取らない場合は、`close()` を呼び出してハンドルまたは接続を解放します。

### ファイルの種類と業務属性を保存する JSON ファイル

保存先：オブジェクトと同じディレクトリ内の `.hai-storage-meta/<ハッシュ>.meta.json`。

ローカルのルートが `./data/storage`、オブジェクトキーが `reports/order-42.txt` の場合、内容は `data/storage/reports/order-42.txt` に保存します。アップロード時に指定した MIME タイプとカスタム属性は `data/storage/reports/.hai-storage-meta/<ハッシュ>.meta.json` に保存します。`file.head()` と `file.getStreamWithMetadata()` はこの metadata ファイルを読み取り、これらの属性を返します。内容の例：

```json
{
  "contentType": "text/plain",
  "metadata": {
    "orderId": "order-42"
  }
}
```

この metadata ファイルには `text/plain` とカスタム属性 `orderId: order-42` が入り、本文・サイズ・更新日時は入りません。アップロード時に両方の属性を省略すると、metadata JSON の内容は `{}` になり、アップロードした本文には影響しません。ファイル名は 64 桁の 16 進数で表した SHA-256 ダイジェストです。Windows ではボリューム ID、ファイル ID、更新時刻、サイズを使います。NTFS では同名のファイルを削除直後に作り直すと以前の作成時刻を引き継ぐことがあるため、作成時刻を計算から除外します。他の環境では従来どおりデバイス ID、inode、作成時刻、更新時刻、サイズを使います。メタデータファイルの名前や内容は手動で変更しないでください。

ローカルストレージの同一インスタンスは複数のアップロードを並行して受け付けます。書き込み、コピー、削除の対象パスが同じ場合は、準備が整った順に一件ずつ確定します。確定直前に現在のファイルを確認し、置き換えまたは削除した版の metadata だけを削除します。例えば、2 件のアップロードと後処理がすべて成功すると、最後に確定したファイルとその metadata だけが残ります。このキューはプロセス間では共有されません。

本文の書き込みや削除が済んでいて metadata の削除だけが失敗した場合、操作は成功を返して警告を記録し、古いファイルが残ることがあります。Storage は過去の残存ファイルを検索せず、`.hai-storage-meta/` ディレクトリも削除しません。現在のファイルに対応する metadata が欠落していたり破損していたりすると、ファイル属性を読み取れません。現行の記録は残してください。

ファイルシステムのスナップショットから復元する際は、本文と `.hai-storage-meta/` を両方保存し、この環境でダイジェストの計算に使う各項目が一致するようにします。通常のコピーでは metadata ディレクトリもコピーしていても情報が変わり、`file.head()` が対応するファイルを見つけられないことがあります。別のファイルシステムに移行する際は、移行元への書き込みを停止し、`file.head()` で種類とカスタム属性を、`file.getStream()` で本文を読み取ります。移行先では `file.put()` で書き込み、新しい metadata ファイルを作成します。

Windows では、ローカルファイルを読み取る際に同じディレクトリへ `<ランダムID>.upload.tmp` という一時的なハードリンクを作り、開いた直後にリンクを削除します。ハードリンクは同じファイルの別名で、内容をコピーしません。開いたストリームは元の内容を読み続け、別のリクエストは元のキーを上書きできます。ファイルシステムがハードリンクに対応し、サービスのアカウントがオブジェクトのディレクトリで一時ファイルを作成・削除できる必要があります。一時リンクは業務オブジェクトの一覧には含まれません。

<a id="windows-metadata"></a>

### Windows のローカルオブジェクトを 1.0.0-rc.4 に移行する

1.0.0-rc.4 への更新時に Windows のローカルディレクトリに既存のオブジェクトがある場合は、書き込みを停止し、ディレクトリ全体をバックアップします。旧版で各キー、本文、`contentType`、`metadata` をエクスポートし、新版の `storage.file.put` で新しいディレクトリに保存します。`head` と `get` で属性と本文を照合してから切り替えます。ロールバック時は旧版と元のディレクトリを復元し、切り替え後の書き込みを照合します。S3 と他の環境のローカルディレクトリには影響しません。
