# @h-ai/tools 設定

[简体中文](tools.md) · [English](tools.en.md) · [日本語](tools.ja.md) · [README](../../../packages/tools/README.ja.md)

[最小例](../function/tools.ja.md#quick-start) · [API 一覧](../function/tools.ja.md#api-reference) · [データ構造](../data/tools.ja.md) · [設定項目と担当](#configuration-fields)

<a id="h-aitools-ファイル設定"></a>

<a id="configuration-entry"></a>

## 設定の読み込み

アプリが Tools のファクトリーにオプションを直接渡します。`tools.define()` で入力 Schema、処理関数、タイムアウトを設定し、`tools.createRegistry()` でレジストリの `authorize` を指定します。成果物ツールには信頼済みの主体とホストのファイル操作を渡します。 [呼び出し引数](../function/tools.ja.md#call-options) · [成果物の利用例](../function/tools.ja.md#artifact-example)

アプリは独自の設定からオプションを取得し、通常の読み込み手順で反映できます。永続実行、データベース、コンテナーの対応付けはホストで構成します。

<a id="configuration-fields"></a>

## ファクトリーのオプションとサービス設定

`maxArtifactBytes` はファイルのファクトリーに渡します。[容量とページ取得](../function/tools.ja.md#artifact-byte-limit)

プロトタイプツールはホストからカタログ、任意の許可リスト、認可済みの読み書き処理を受け取ります。[プロトタイプツール](../function/tools.ja.md#prototype-tools)を参照してください。

<a id="local-service"></a>
<a id="job-environments"></a>

永続サービスの使用範囲とコンテナー環境は [Tools Runner の設定](tools-runner.ja.md) を参照してください。
