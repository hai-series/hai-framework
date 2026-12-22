# ビルド、デプロイ、復旧

[简体中文](delivery.md) · [English](delivery.en.md) · [日本語](delivery.ja.md) · [設定一覧](README.ja.md)

[デプロイ計画を確認する](#roles) · [サブディレクトリに配置する](#subpath) · [静的サイトを公開する](#pages) · [ビルドと実行時の値を分ける](#environment) · [配布先の接続を確認する](#ssh) · [外部 HTTPS ゲートウェイを使う](#gateway) · [証明書を確認する](#certificate) · [更新範囲を選ぶ](#release) · [オフラインで配布する](#offline) · [永続データを保護する](#baseline) · [失敗から復旧する](#rollback)

<a id="roles"></a>

## デプロイ計画を確認する

`hai.json` の `build` と `deploy` を読み、計画のサービス、配布先、成果物を確認します。ビルド前に取得元とプロキシを確認し、サービス側から DB、キャッシュ、オブジェクトストレージへの疎通を試します。

`pnpm run deploy --env prod --plan` で対象サービスを確認します。イメージビルドの `--concurrency` は 1 または 2、既定値は 2 です。`--runtime auto` では Podman が優先されます。そのビルドで出力された成果物のディレクトリを使います。

[cli](cli.ja.md) · [deploy](deploy.ja.md)

<a id="subpath"></a>

## サブディレクトリに配置する

ビルド前に `PUBLIC_BASE_PATH` を設定します。分離したフロントエンドでは API アドレスも設定し、深いリンク、認証後の遷移、静的ファイル、API を確認します。

ゲートウェイが `/somepath/` だけを公開する場合は Serv のルートにも同じ接頭辞を付けます。プロキシ、ヘルスチェック、ブラウザー側の API ベースと公開ビルド設定を合わせます。

```yaml
http:
  apiPrefix: /somepath/api/v1
  health:
    path: /somepath/health
    readyPath: /somepath/ready
  docs:
    path: /somepath/docs
    requireAuth: true
  openapi:
    path: /somepath/openapi.json
```

[cli](cli.ja.md)

<a id="pages"></a>

## 静的サイトを公開する

サーバー専用ルートを使わない場合は静的出力を選びます。Pages のベースパスと公開後の子ページの再読み込みを確認します。

website テンプレートでは POSIX シェルで `HAI_BUILD_STATIC=1 PUBLIC_BASE_PATH=/docs-site pnpm build` を実行します。ドメイン直下ならベースパスは省略します。ビルドプロセスに直接指定してください。ネイティブアプリはサイトのベースパスを省略し、API の URL を別途設定します。

[cli](cli.ja.md)

<a id="environment"></a>

## ビルドと実行時の値を分ける

秘密情報は配布先の実行環境で管理します。フロントエンドに含める公開値は再ビルドします。変数の存在は値を出力せず確認します。

バックエンドは起動時に `config/.env.runtime` を読み込みます。配布アーカイブを非公開で保管してください。変更後は対象のバックエンドを再起動し、次回のリリースに使う設定元にも反映します。

[runtime](runtime.ja.md)

<a id="ssh"></a>

## 配布先の接続を確認する

配布用アカウントで SSH、コンテナーエンジン、ポート、接続先を確認します。ミドルウェアが共有か今回の配布対象かも調べます。

Deploy が受け取る設定のテスト例です。接続先、鍵ファイル、ポートは環境に合わせてください。デプロイ用アカウントで対象のエンジンと配置先ディレクトリが利用できることを確認します。

```json schema=@h-ai/deploy:DeployConfigSchema
{
  "environment": "test",
  "provider": {
    "type": "docker-ssh",
    "ssh": { "host": "server.example.invalid", "username": "deploy", "port": 22, "auth": "key", "identityFile": "/home/operator/.ssh/orders", "strictHostKeyChecking": true, "connectTimeoutSeconds": 10 },
    "remote": { "baseDir": "/opt/hai/apps", "runtime": "auto" },
    "expose": { "hostPort": 18080, "containerPort": 3000 }
  },
  "services": {},
  "container": { "s3Engine": "rustfs" }
}
```

Vercel ではプロバイダー設定を切り替え、トークンをデプロイ環境から渡します。

```json schema=@h-ai/deploy:DeployConfigSchema
{
  "provider": { "type": "vercel", "token": "${VERCEL_TOKEN}" }
}
```

[deploy](deploy.ja.md)

<a id="gateway"></a>

## 外部 HTTPS ゲートウェイを使う

転送先ポート、公開パス、信頼するプロキシを確認します。外部からヘルスチェックと認証済みの要求を試します。

[serv](serv.ja.md)

<a id="certificate"></a>

## 証明書を確認する

TLS の終端を確認し、その場所で公開ホスト名に対する証明書を検証します。秘密鍵は配布先で管理します。

既存の証明書を使う場合、リリースを準備する前に公開ドメイン、証明書チェーン、秘密鍵のパスを確認してください。

```json schema=@h-ai/deploy:DeployConfigSchema
{
  "provider": {
    "type": "docker-ssh",
    "expose": {
      "hostPort": 80,
      "https": {
        "type": "files",
        "domain": "app.example.com",
        "certificateFile": "./certs/fullchain.pem",
        "privateKeyFile": "./certs/privkey.pem"
      }
    }
  }
}
```

自動発行では DNS、外部からの到達性、発行サービスの利用規約を先に確認します。この例では運用者が規約に同意済みと仮定しています。

```json schema=@h-ai/deploy:DeployConfigSchema
{
  "provider": {
    "type": "docker-ssh",
    "expose": {
      "hostPort": 80,
      "https": {
        "type": "letsencrypt",
        "domain": "app.example.com",
        "email": "ops@example.com",
        "acceptTerms": true
      }
    }
  }
}
```

[deploy](deploy.ja.md)

<a id="release"></a>

## 更新範囲を選ぶ

前回の成功時と比較します。共通基盤の変更では全体計画を確認し、差分更新なら置換対象のサービスを確認します。

初回は全サービスを含む成果物を使います。既存の構成を確認すれば、次回以降の Web のみの更新に `--build` と `--services web` を指定できます。ヘルスチェックと対象リリースを照合します。

[deploy](deploy.ja.md)

<a id="offline"></a>

## オフラインで配布する

アーカイブを転送して検証し、同梱手順を配布先で実行します。起動前にエンジン権限、空き容量、必要な設定を確認します。

`pnpm run deploy --env prod --build --bundle-only` で適用前のアーカイブを作成します。転送前に `manifest.json` と `APPLY.txt` を確認します。適用するアカウントでエンジン、アーキテクチャ、ボリュームを確認してください。

[deploy](deploy.ja.md)

<a id="baseline"></a>

## 永続データを保護する

永続認証情報とボリュームを交換可能な配布物から分け、データのバックアップと確認済みの配布記録を保存します。

現在のリリース記録から直近の成功バージョンを確認できます。業務データと永続化された認証情報は別にバックアップし、復旧用にそのバージョンの成果物を保管します。

[deploy](deploy.ja.md)

<a id="rollback"></a>

## 失敗から復旧する

配布途中の復旧と成功後のロールバックを分けます。バージョン、設定、稼働状態、注文照会を確認します。DB 変更には個別の復旧計画が必要です。

更新が失敗したら `recoveryStatus` または `remoteRecovery` を調べます。`passed` の場合も旧版で実際のリクエストを確認します。復旧失敗時はログを保全し、旧版のヘルスチェックのパスとポートを照合します。再デプロイ前に旧コードが現在のデータを読めるか確認してください。

[deploy](deploy.ja.md)
