# レイアウト例

「良い例と悪い例」で幅をそろえて両方を操作します。例えばメンバーの表をカードに切り替え、詳細を開けるか確かめます。「スマホ」を選ぶかウィンドウを狭め、改善方法と確認点を読みます。「実装コード」で両方のコードを比較できます。「解説と関連コンポーネント」を開くと画像とリンクを確認できます。

<a id="navigation"></a>

## 項目数に応じたナビゲーション

[サブナビゲーション](https://framework.hai-infra.com/ui/ja/workspace-navigation/)を開きます。プリセットを変えると初期化されるため、下書きの保持は同じプリセット内で確認します。

| 場面とデモ | 操作 | 確認点 |
| --- | --- | --- |
| [1 件 · 直接表示](https://framework.hai-infra.com/ui/ja/workspace-navigation/) | 現在のプロジェクトだけにする | タイトルは残り、空の列は消える |
| [3 件 · 上部](https://framework.hai-infra.com/ui/ja/workspace-navigation/) | ダッシュボードに移動して戻る | 下線が移動し、各プロジェクトのチェックが残る |
| [8 件 · サイドバー](https://framework.hai-infra.com/ui/ja/workspace-navigation/) | 境界線をドラッグし左右キーで微調整 | 幅が変わっても本文を操作できる |
| [16 件 · 階層](https://framework.hai-infra.com/ui/ja/workspace-navigation/) | 「受注」で検索後に消去し「運用」を開く | 親グループが表示され、消去すると元の開閉状態に戻る |

![16 件のプロジェクトと選択中の進捗](../images/ui-component-workspacenavigation.ja.png)

「横並び」と「縦並び」を試します。横は左右、縦は上下、両端へは Home と End、決定は Enter を使います。スマートフォンでは上部からドロワーを開き、項目を選ぶか Escape で戻ります。

<a id="work"></a>

## 管理画面と連続処理

| 場面とデモ | 操作 | 確認点 |
| --- | --- | --- |
| [管理画面](https://framework.hai-infra.com/ui/ja/layouts/#admin) | 設定からチームメンバーに移動 | 設定専用の列が消え、一覧が広がる |
| [設定](https://framework.hai-infra.com/ui/ja/layouts/#settings) | アカウントと通知を切り替える | 左の選択肢を維持し右のフォームだけが変わる |
| [受信箱](https://framework.hai-infra.com/ui/ja/layouts/#inbox) | 2 通目を選択し幅を狭める | 一覧と詳細を一つずつ表示し、戻る操作を保つ |
| [メンバー一覧](https://framework.hai-infra.com/ui/ja/crud-page/) | 状態を絞り、表とカードを切り替える | 同じ結果と許可された操作が残る |
| [行内の詳細](https://framework.hai-infra.com/ui/ja/data-table/) | メンバーを展開しタスクを一つ完了 | 対象メンバーの進捗だけが変わる |
| [ダッシュボード](https://framework.hai-infra.com/ui/ja/dashboard-grid/) | 指標の領域を狭める | 列数が変わり、名前と値は隣り合う |

**2 種類のカードを比較する**　[メンバーの CRUD](workflows.ja.md#members) はフィールドからカードを生成します。下図の「クイック絞り込みとカード」では `tableCell` で状態をバッジにしています。この節の「メンバー一覧」では `card` で名前、状態、操作を横に並べます。名前と詳細ボタンから同じ人の詳細が開くことを確認します。[項目の配置とカスタムカード](../function/ui.ja.md#responsive-records) も参照してください。

![状態と操作をカードに表示](../images/ui-crud-responsive.ja.png)

<a id="cards"></a>

## 14 項目のうち 5 項目をカードに表示する

名前、メール、部署、職種、状態でメンバーを見分けます。社員番号、プロジェクト、最終ログインは詳細や表で確認します。`cardFields` でカードの項目と順番を指定します。

| 場面とデモ | 操作 | 確認点 |
| --- | --- | --- |
| [カードの項目を選択](https://framework.hai-infra.com/ui/ja/crud-page/) | カードに切り替え、「カードに全項目を表示」をオン、オフにします。Mina の詳細を開き、表に戻ります。 | カードは 5 項目と 14 項目に切り替わります。5 項目に戻しても社員番号 HA-0138 は詳細と表で確認できます。 |

**項目の選び方**　先頭に対象を識別する項目、次に連絡先、続いて判断に必要な情報を置きます。目安は 4～6 項目です。悪い例では `inList: false` により社員番号が表からも消えます。配置全体を変える場合は[メンバー一覧](#work)を参照してください。

![カードには 5 項目、表と詳細には 14 項目を表示](../images/ui-crud-card-fields.ja.png)

<a id="entry"></a>

## 初回利用とモバイル操作

| 場面とデモ | 操作 | 確認点 |
| --- | --- | --- |
| [ログイン](https://framework.hai-infra.com/ui/ja/layouts/#auth) | パスワード再設定をスマホ表示にする | 入力欄と戻る操作が優先される |
| [モバイルホーム](https://framework.hai-infra.com/ui/ja/layouts/#mobile) | 下部の項目を切り替える | 現在地が分かり末尾も固定バーに隠れない |
| [ポータル](https://framework.hai-infra.com/ui/ja/layouts/#portal) | 画面幅を狭める | 画像が見出しを圧迫せず、次の操作が分かる |
| [2 列の入力](https://framework.hai-infra.com/ui/ja/form-layout/) | ドロワー幅まで狭める | 項目は 1 列になり説明文が折り返す |
| [エディター](https://framework.hai-infra.com/ui/ja/code-workspace/) | ファイルを選んで一覧を開閉 | 選択内容が残り、長い行は内部でスクロールできる |

[実装例](../function/ui.ja.md#workspace-navigation) · [操作例](interactions.ja.md)
