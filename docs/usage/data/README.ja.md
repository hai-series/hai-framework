# データ構造

モジュールごとに、データベースのテーブルとインデックス、キャッシュキーと有効期限、ファイルのメタデータ、レスポンス、実行時のレコードを確認できます。各ページにはデータの管理元、読み書きや削除の時期、時刻の単位とマスキングの範囲を記した例があります。

- ログインやアクセスの問題を調べるときに、ユーザーと権限のテーブル、セッションを保存するキャッシュを確認する。[IAM データ構造](iam.ja.md)
- 添付ファイルの保存場所と、オブジェクトキーとメタデータの対応を調べる。[Storage のオブジェクト](storage.ja.md#object-storage)
- レスポンスの結果とエラーの項目を確認する。[Core データ構造](core.ja.md)

複数のインスタンスでレコードを共有できるか、再起動後も残るかを調べるときは、使用中のストレージバックエンドも確認します。[設定リファレンス](../configuration/README.ja.md#modules)

## 実行基盤と API

[core](core.ja.md) · [api-contract](api-contract.ja.md) · [api-client](api-client.ja.md) · [crypto](crypto.ja.md) · [serv](serv.ja.md) · [kit](kit.ja.md)

## データとファイル

[reldb](reldb.ja.md) · [cache](cache.ja.md) · [storage](storage.ja.md) · [vecdb](vecdb.ja.md) · [datapipe](datapipe.ja.md)

## アプリ機能

[iam](iam.ja.md) · [ai](ai.ja.md) · [tools](tools.ja.md) · [tools-runner](tools-runner.ja.md) · [audit](audit.ja.md) · [feedback](feedback.ja.md) · [payment](payment.ja.md) · [reach](reach.ja.md) · [scheduler](scheduler.ja.md) · [ui](ui.ja.md) · [capacitor](capacitor.ja.md) · [Hai Agent](agent.ja.md)

## ビルドと実行

[cli](cli.ja.md) · [deploy](deploy.ja.md) · [runner](runner.ja.md)
