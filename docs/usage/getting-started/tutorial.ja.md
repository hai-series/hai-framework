# 注文運用コンソールを作る

一つのフルスタックプロジェクトで、データベースと型付き API からブラウザー画面までを実装します。基本手順を終えると、`business_operator` で注文を登録し、`audit_admin` で閲覧のみできることを確認できます。監査記録、添付ファイル、通知、AI、デプロイの前提条件は各手順に記載しています。

[简体中文](tutorial.md) · [English](tutorial.en.md)

**作成済みの場合**　`my-app` をそのまま使います。`order-console` は `my-app`、`orderConsoleContract` は `myAppContract` と読み替えて、起動中なら[アカウントの確認](create.ja.md#first-run-check)に進みます。

<a id="first-order"></a>

## まず注文を 1 件登録する

最初の 3 章で 12.50 元の注文を登録し、別のアカウントで確認できます。第 4 章の最初の節で新規注文に監査記録を追加します。添付ファイル、通知、AI、デプロイは必要に応じて選べます。

| 章を終えるとできること | 使う機能 |
| --- | --- |
| [サービスを起動してログインする](create.ja.md) | CLI、Core の設定、フルスタックテンプレート |
| [注文を DB に保存して API を公開する](serv.ja.md) | RelDB、API Contract、Serv、IAM |
| [ブラウザーで注文を登録し、アカウントごとに権限を確認する](kit.ja.md) | API Client、Svelte と Hai UI、IAM セッション、Crypto |
| [監査を記録し、添付ファイルと日次集計の追加を計画する](develop.ja.md) | Audit、Storage、Scheduler、Reach、Feedback |
| [AI に注文を照会させ、データへのアクセスを制御する](acp-tools.ja.md) | AI、Tools、Tools Runner、Runner、ACP |
| [変更を検証してテスト環境に引き渡す](build.ja.md) | CLI によるビルド、Deploy、更新前の検査 |

<a id="tutorial-scope"></a>

## 動作環境と対象範囲

[動作環境](../overview/environment.ja.md)に従って Git、Node.js、pnpm、ブラウザーと npm レジストリへの接続を用意します。生成時のローカル設定を使えます。すでに `order-console` があれば[業務用アカウントの確認](create.ja.md#first-run-check)に進みます。

この例には一つの運用チームがあります。注文 ID はサーバーで発行し、金額は人民元の補助単位「分」の整数で記録します。複数の販売者に対応する場合は、セッションから販売者の範囲を決め、注文の検索と添付ファイルの認可に反映してから API を公開してください。SQLite、インメモリキャッシュ、テスト用の設定はローカルで使えます。複数ノードを運用する前に共有サービスに切り替えます。

既存プロジェクトがある場合は必要な章から始められます。SvelteKit アプリでは同じ注文サービスを Kit のサーバールートから呼び出せます。設定と API の詳細は各章のリンクから確認できます。 [フレームワーク概要](../overview/README.ja.md) · [モジュール API](../function/README.ja.md)

<a id="extend-orders"></a>

## 同じ注文フローを拡張する

| 追加する機能 | 接続先とデータの扱い |
| --- | --- |
| [契約書や CSV を取り込む](../function/datapipe.ja.md) | 承認済みの列を DataPipe で抽出・整形します。結果のプレビューを示し、権限のある担当者の確認後に書き込みます。 |
| [過去の領収書を検索する](../function/vecdb.ja.md) | 認可済みの領収書を索引化します。VecDB が返した ID を注文 DB で確認し、対象範囲と権限を検証します。 |
| [サービスを複数ノードで動かす](../function/cache.ja.md) | セッション、レート制限、暗号化の鍵交換は共有 Cache に置きます。注文のトランザクションは RelDB で処理します。 |
| [オンライン決済を受け付ける](../function/payment.ja.md) | サーバー側で金額を読み取って Payment を呼びます。署名、注文との対応、照合を確認して状態を更新します。重複通知は一度だけ処理します。 |
| [現場で領収書を撮影する](../function/capacitor.ja.md) | Capacitor で注文画面を再利用し、カメラの許可と選択の失敗を処理します。同じ添付認可でアップロードし、ログアウト時に非公開状態を消去します。 |
| [音声メモを取り、集計を読み上げる](../function/ai.ja.md#audio) | 許可された端末で文字起こしや音声合成のモデルを選びます。明示的な確認後にだけ注文の添付として音声を保存します。 |
| [システム間で作業を委譲する](../function/ai.ja.md#a2a) | A2A で管理された機能を公開するか、ACP でワークスペースに接続します。認証済みの主体を用い、各ターンで必要なツールに限定します。 |
| [担当者から問題を報告する](../function/feedback.ja.md) | 注文 ID とリクエスト ID をフィードバックにひも付けます。Feedback で対応し、非公開の添付ファイルは権限を確認します。 |

[プロジェクトの生成へ進む](create.ja.md) · [クイックスタート](README.ja.md)
