# 操作例

両方の例で同じ受け入れテストを試します。Lin を検索し、3 ページ目で休眠を選びます。悪い例は 3 ページ目のままで、推奨例は Lin を保って 1 ページ目に戻ります。原因と改善方法を読み、「実装コード」で両方を比較し、推奨例をアプリに適用します。「解説と関連コンポーネント」で確認点を参照できます。権限、通信障害、入力変換、ソフトウェアキーボードは実際のアプリで確認します。

<a id="query"></a>

## 検索から個別の操作まで

| 場面とデモ | 操作 | 確認点 |
| --- | --- | --- |
| [変換中の確定](https://framework.hai-infra.com/ui/ja/filter-bar/) | Enter で変換を確定し、もう一度押す | 確定時の通信はゼロ、次の操作で 1 回検索 |
| [絞り込み](https://framework.hai-infra.com/ui/ja/crud-filter-bar/) | 日付の入力後に閉じて開く | 下書きは残り、結果には適用済みの条件だけが出る |
| [状態切替](https://framework.hai-infra.com/ui/ja/crud-page/) | 氏名で検索し、3 ページ目から休眠を選ぶ | 1 ページ目に戻り、氏名、並び順、表示件数を維持 |
| [並べ替え](https://framework.hai-infra.com/ui/ja/data-table/) | 「田中」で検索し「森」を未確定のまま列で並べ替える | 検索条件は「田中」、入力欄は「森」 |
| [最終行](https://framework.hai-infra.com/ui/ja/pagination/) | 最終ページのテスト用データを 1 件削除 | 件数が更新され、データのあるページに戻りフォーカスが見える |
| [連続確認](https://framework.hai-infra.com/ui/ja/crud-detail-panel/) | 2 行目の詳細を閉じて次の行を確認 | 元の行付近に戻り、条件とスクロール位置を維持 |

![一覧と詳細の照合](../images/ui-table-details.ja.png)

<a id="editing"></a>

## 入力、変更、確認

![ドロワーで項目を編集](../images/ui-crud-edit-drawer.ja.png)

| 場面とデモ | 操作 | 確認点 |
| --- | --- | --- |
| [書式エラー](https://framework.hai-infra.com/ui/ja/form-field/) | メールの @ を省いて移動し、修正 | 書式例が出て、修正で消え、他の値は残る |
| [パスワード表示](https://framework.hai-infra.com/ui/ja/password-input/) | 入力途中で表示を切り替える | 値を保持し、次に表示か非表示かが読み上げられる |
| [競合検出のある編集](https://framework.hai-infra.com/ui/ja/crud-edit-panel/) | 同じ項目を 2 か所で開き、順に保存 | 競合時は入力を残し、照合の方法を示す |
| [長いフォーム](https://framework.hai-infra.com/ui/ja/drawer/) | スマートフォンのドロワーで末尾に入力 | キーボード表示中も項目、エラー、送信に到達できる |
| [削除の中止](https://framework.hai-infra.com/ui/ja/crud-delete-confirm/) | テスト用ロールの削除確認で Esc | 対象と影響が分かり、書き込みなしでフォーカスが戻る |
| [二重送信](https://framework.hai-infra.com/ui/ja/form/) | 低速回線で保存を 2 回押す | 書き込みも結果の通知も 1 回 |

<a id="recovery"></a>

## 待機、空の状態、復旧

| 場面とデモ | 操作 | 確認点 |
| --- | --- | --- |
| [初回表示](https://framework.hai-infra.com/ui/ja/skeleton/) | 注文の初回取得を遅くする | 仮表示で領域を確保し、操作位置がずれない |
| [0 件](https://framework.hai-infra.com/ui/ja/empty/) | 作成直後と絞り込み後の 0 件を比べる | 前者は権限に応じて新規作成、後者は条件解除 |
| [検索失敗](https://framework.hai-infra.com/ui/ja/result/) | 2 回目の検索を失敗させて再試行 | 前の結果と分かり、失敗時の条件で再検索 |
| [一部の失敗](https://framework.hai-infra.com/ui/ja/file-upload/) | 2 ファイルの片方を中断し再試行 | 個別に進捗と失敗を表示し、成功分は送信しない |
| [セッション切れ](https://framework.hai-infra.com/ui/ja/session-recovery-dialog/) | 編集中に期限切れを再現 | 再認証を案内し、復元可能な下書きを確認、二重書き込みを防ぐ |
| [グラフの欠損](https://framework.hai-infra.com/ui/ja/chart/) | 欠損と実測値 0 を混ぜる | 欠損と 0 を区別でき、単位と要約が読める |

<a id="access"></a>

## キーボード、タッチ、テーマ

![表の選択状態と操作](../images/ui-component-table-selection.ja.png)

| 場面とデモ | 操作 | 確認点 |
| --- | --- | --- |
| [横移動](https://framework.hai-infra.com/ui/ja/workspace-navigation/) | 3 件で先頭から右矢印、Enter | フォーカス移動後、確定時に内容と現在地が変わる |
| [グループ検索](https://framework.hai-infra.com/ui/ja/workspace-navigation/) | 16 件で「受注」を検索し、結果を選ぶ | 検索中は親と一致項目を残し、選択後はドロワーが閉じる |
| [ダイアログ](https://framework.hai-infra.com/ui/ja/modal/) | Tab と Shift+Tab で一周し Esc | 閉じるまで内部を移動し、元のボタンに戻る |
| [テーマ比較](https://framework.hai-infra.com/ui/ja/theme-selector/) | ライト、ダーク、高コントラストで開く | 選択、ホバー、無効、フォーカスを区別でき、色見本が画面に合う |
| [親指操作](https://framework.hai-infra.com/ui/ja/bottom-nav/) | セーフエリアのある端末で端の項目を押す | システム操作と重ならず、本文末尾まで表示できる |
| [長い翻訳](https://framework.hai-infra.com/ui/ja/workspace-layout/) | 言語を切り替えて文字を 200% に拡大 | 長い見出しが読め、主要操作に届き、ページ全体の横スクロールが生じない |

[設計ガイド](README.ja.md) · [レイアウト例](layouts.ja.md)
