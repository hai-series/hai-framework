# 検証・デプロイ・更新

[チュートリアル目次](tutorial.ja.md) · [前の章](acp-tools.ja.md)

同じ `order-console` を検証します。注文の登録と監査担当者の権限を確認してから、テスト環境に渡すイメージを作ります。アプリのバージョンとイメージのビルド ID を両方記録しておきます。

<a id="browser-startup"></a>
<a id="浏览器启动检测"></a>

## ブラウザーでの確認とコンパイル

開発プロセスを終了し、プロジェクトのルートで実行します。生成されたブラウザーテストには Google Chrome が必要です。生成テストはテンプレートの動作を確認します。注文機能は個別のテストを用意するか、表の手順で確認します。

```sh
# 契約の型とアプリのコードを確認する。
pnpm typecheck
pnpm lint

# 契約、サービス、フロントエンドの順にコンパイルする。
pnpm build

# テンプレートのテストとブラウザーの回帰テストを実行する。
pnpm test
pnpm test:e2e
```

| シナリオ | 期待結果 |
| --- | --- |
| 担当者が注文を登録して再読み込みする | 金額と注文 ID が変わらない |
| 監査担当者が注文を読み取り、登録も試す | 読み取りは成功し、登録は業務エラー 403 になる |
| 最低バージョンに満たないブラウザーで開く | 独立した更新ページに検出したバージョン、確認できる安定版の公開日、最低バージョン、公式更新リンク、管理対象端末向けの案内が表示される |

<a id="verify-artifact"></a>
<a id="统一命名"></a>
<a id="在自动化中使用本次结果"></a>

## テスト環境向けのイメージを作る

Docker または Podman と対象環境の設定を用意します。`serv` と `web` は一度にビルドできます。並行実行する場合はジョブごとに結果ファイルを分けます。

```sh
# CLI を直接呼び出す。成功すると今回のビルド結果が標準出力に出る。
pnpm exec hai build --target image --json > build-result.json

# マニフェストとアーカイブへのパスをリリース記録に保存する。
# パスを置き換え、対象環境に書き込まずにデプロイ計画を確認する。
pnpm exec hai deploy packages/order-console-serv --env test --artifact-dir /path/to/this-build --plan
```

`build-result.json` の `artifactDir` は今回の成果物ディレクトリで、`manifestPath` はマニフェストへのパスです。イメージの役割、バージョン、プラットフォーム、SHA-256 を確認してから、ディレクトリを `pnpm exec hai deploy` に渡します。初回はすべてのサービスが必要です。ヘルスチェック、ログイン、既存注文と新規注文を確認してから本番への展開を判断します。ロールバック前には旧アプリが現在の DB を読めるか確認します。 [デプロイとロールバックのガイド](../operations/deployment.ja.md) · [ビルドとデプロイ設定](../configuration/delivery.ja.md)

<a id="upgrade"></a>

## 同じアプリを更新する

更新用ブランチに現在のロックファイルと設定を残します。公開済みの更新先を事前検査し、パッケージ、設定、Skills の差分を確認します。

```sh
# 確認済みの正確なバージョンを変数に設定する。このコマンドは調査のみ。
target_version=$(pnpm view @h-ai/cli@latest version)
pnpm exec hai upgrade "$target_version"
```

結果の `releaseComplete`、`releases`、プロジェクト固有の変更を確認します。依存関係と設定の変更には同じ検証手順を適用します。複製したデータでマイグレーション後のログイン、既存注文、監査を確認します。ロールバック条件を満たす場合に備えて、旧イメージとリリース前のバックアップを保管します。 [CLI の事前検査](../function/cli.ja.md)

<a id="iam-readiness"></a>

### 複数台でログインと権限を確認する

隔離した同じデータベースと共有キャッシュに接続するインスタンスを 2 台用意します。テスト用アカウントで A にログインし、B で許可されたリソースを読めることと、権限外のリソースへのアクセスが拒否されることを確認します。A でログアウトしたら、失効したセッションで B にアクセスできないことを確認します。

A を停止し、B で再ログインして書き込みと読み取りの結果を記録します。A の復旧後にユーザー ID、ロール、ロック状態、セッションを照合します。初期化時の `hai:iam:901` はサーバー側の原因を調べます。`hai:reldb:020` が出たら[アカウント表](../data/iam.ja.md#table-hai-iam-users)と実際の構造を比較します。権限に差がある場合は[共有キャッシュの復旧](../data/iam.ja.md#iam-read-cache-recovery)を参照してください。

<a id="stored-text-and-time"></a>

### 既存の長文列と時刻列を更新する

利用中のテーブルだけを対象にします。書き込みとキュー処理を止め、データ、索引定義、対応するアプリの版をバックアップし、コピーで手順を試してください。`IF NOT EXISTS` は既存列の型を変更しません。H5 では NULL を許可する `vision_records.user_id` が必要です。欠けている場合は先に追加し、所有者不明の行は NULL のままにします。`created_at` は有効な非負の整数ミリ秒で、安全な整数の範囲内に限ります。数字の文字列は小数部がすべてゼロなら変換できます。その他の形式は作業を止めて確認します。

MySQL では対象の表に対応する文だけを実行します。例はサンプルの表名と NULL 制約に従います。列の変更は暗黙にコミットされます。

```sql
ALTER TABLE partner_leads MODIFY message LONGTEXT NOT NULL;
ALTER TABLE hai_reach_template MODIFY body LONGTEXT NOT NULL;
ALTER TABLE hai_reach_send_log
  MODIFY body LONGTEXT NULL, MODIFY vars_json LONGTEXT NULL, MODIFY extra_json LONGTEXT NULL;
UPDATE vision_records SET created_at = SUBSTRING_INDEX(created_at, '.', 1)
  WHERE created_at REGEXP '^[0-9]+[.]0+$';
ALTER TABLE vision_records
  MODIFY prompt LONGTEXT NULL, MODIFY analysis LONGTEXT NOT NULL,
  MODIFY tags_json LONGTEXT NOT NULL, MODIFY created_at BIGINT NOT NULL;
```

PostgreSQL と SQLite の長文列は `TEXT` のままです。PostgreSQL では `ALTER TABLE vision_records ALTER COLUMN created_at TYPE BIGINT USING created_at::numeric::bigint` を実行します。SQLite ではトランザクション内で新定義の表を作り、列名を指定して `CAST(created_at AS INTEGER)` で時刻を変換しながらコピーします。件数と値を照合してから表を入れ替え、`idx_vision_records_user_created(user_id, created_at)` と独自の索引やトリガーを再作成してください。

書き込みを再開する前に所有者、件数、履歴の並び、長文の読み戻し、送信待ちの通知を確認します。検証に失敗したら書き込みを停止したまま、バックアップと対応する版を復元します。新しい長文がある場合は、切り捨てを避けるため先にエクスポートして照合してください。

<a id="native-builds"></a>
<a id="原生和离线条件"></a>

## ネイティブビルドとオフラインの前提

このチュートリアルで生成するのは Web です。モバイルやデスクトップを追加する場合は、プロジェクト生成時に対応するフロントエンドを選び、共有の注文画面を使います。既存プロジェクトには同じバージョンのテンプレートを参考に追加します。Android は SDK と JDK、またはコンテナーが必要です。iOS は macOS と Xcode、デスクトップは対象の Tauri ツールチェーンを使います。

```sh
# 対応ホストを有効にしたプロジェクトでデバッグ版を作り、実機にインストールする。
pnpm build --target app --platform android --runtime auto --debug
# Linux ホストで Linux x64 のデスクトップ版を作る。
pnpm build --target desktop --platform linux --arch x64
```

<a id="原生应用名称"></a>

### ネイティブアプリの表示名

フルスタックのネイティブアプリはサービスパッケージの `config/_core.yml` から表示名を読みます。`HAI_CORE_NAME` で上書きできます。プロジェクトの識別子とバージョンは `package.json` に従います。既存のネイティブプロジェクトでは各プラットフォーム側の表示名も更新します。

<a id="desktop-updates"></a>

### デスクトップアプリの更新

Linux x64 AppImage と Windows x64 NSIS は任意で自動更新機能を使えます。保護された署名キーと HTTPS の更新マニフェストを用意します。隔離した端末で、旧バージョンでの通知、署名、インストール、再起動後のバージョンを確認します。 [デスクトップ更新の設定](../configuration/experience.ja.md)
