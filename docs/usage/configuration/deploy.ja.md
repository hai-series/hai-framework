# @h-ai/deploy 設定

[简体中文](deploy.md) · [English](deploy.en.md) · [日本語](deploy.ja.md) · [README](../../../packages/deploy/README.ja.md)

[最小例](../function/deploy.ja.md#quick-start) · [API 一覧](../function/deploy.ja.md#api-reference) · [データ構造](../data/deploy.ja.md) · [設定項目と担当](#configuration-fields)

<a id="configuration-sources"></a>

<a id="configuration-entry"></a>

## 設定の読み込み

CLI はプロジェクトルートの `hai.json` から `deploy` オブジェクトを読み込みます。ワークスペースでは `hai deploy` に実際のサービスディレクトリを指定します。CLI はそこからサービスの依存関係と `config/_*.yml` を読み込みます。モードは `--env` または対話プロンプトで選びます。非対話実行では `--env` と、環境ディレクトリにある `.env.<モード>` が必要です。ファイルの中身は空でも構いません。サービスに `.env` があればそのディレクトリ、なければワークスペースルートを使用します。`--env-dir` で変更できます。 [CLI のプロジェクト設定](cli.ja.md)

SDK の `deploy.init(config)` には同じ `deploy` オブジェクトの中身を渡します。`config.environment` が既定のモードで、呼び出しごとの `options.environment` が優先されます。モードを明示すると、そのモードの環境ファイルが必要になり、リソースのプロジェクト名にモードが付きます。例えば `orders-test` になります。モードを省略すると SDK は `prod` の環境を参照します。`.env.prod` がなくても読み込みを続け、プロジェクト名は `orders` のままです。

設定値は、プロセス環境、`.env.<モード>.local`、`.env.local`、`.env.<モード>`、`.env`、設定ファイルの値、スキーマの既定値の順で優先します。例えば `HAI_DEPLOY_PROVIDER_SSH_HOST` で対応するデプロイ設定を上書きできます。認証情報は Git が無視するモード専用の非公開ファイルに置くか、プロセスに注入します。配布時、CLI はプロセスにない変数をローカルの認証情報ファイルから補います。読み取り専用の計画ではこの読み込みを省きます。`.env.example` は変数一覧の管理に使います。 [環境と認証情報の記録](../data/deploy.ja.md#environment-records)

CLI は次回の実行時にファイルを読み直します。SDK で対象設定を変更した場合は再初期化します。Docker ターゲットのコンテナ、公開入口、管理対象の実行時設定は、新しいリリースを適用すると更新されます。Vercel にはビルド済みの出力をアップロードし、デプロイ時に環境変数をプラットフォームと同期します。イメージビルド、ダウンロード元、ネイティブパッケージは、プロジェクト設定の別のセクションを使います。 [ビルドとダウンロードの設定](cli.ja.md#haijson)

<a id="configuration-fields"></a>

## 設定項目

表のパスはプロジェクトルートの `hai.json` を基準とします。SDK に渡すときは `deploy.` を省きます。

<a id="environment"></a>

### 環境

| パス | 型と値 | 必須条件と既定値 | 用途 |
| --- | --- | --- | --- |
| `deploy.environment` | 先頭が半角英数字で、残りが半角英数字、`_`、`-` の文字列 | 任意 | SDK の既定モード。`production` は `prod`、`development` は `dev` に対応します。`local` と `example` は予約名です。`test` や `preview` などのモード名はプロジェクトが選びます |

<a id="provider"></a>

### プロバイダー

| パス | 型と値 | 必須条件と既定値 | 用途 |
| --- | --- | --- | --- |
| `deploy.provider` | オブジェクト | 必須 | デプロイ先のプラットフォーム設定 |
| `deploy.provider.type` | `docker-ssh`、`vercel` | 必須 | コンテナホストまたは Vercel を選択 |
| `deploy.provider.token` | 空でない文字列 | Vercel で必須 | Vercel プロジェクト用のトークン。`HAI_DEPLOY_PROVIDER_TOKEN` で注入できます |

Docker ターゲットはイメージ成果物を使用します。Vercel はバージョン `3` の `.vercel/output` を使用します。SvelteKit では `@sveltejs/adapter-vercel` の導入と設定が必要です。 [配布方法と結果](../function/deploy.ja.md#delivery)

<a id="docker-connection"></a>

### Docker ホストへの接続とエンジン

| パス | 型と値 | 必須条件と既定値 | 用途 |
| --- | --- | --- | --- |
| `deploy.provider.ssh` | オブジェクト | オンラインデプロイとリモート確認で必須、オフラインパッケージ作成では任意 | ローカルの OpenSSH を使って接続 |
| `deploy.provider.ssh.host` | ホスト名、IP または OpenSSH のホスト別名 | `ssh` を指定する場合に必須 | 接続先。HTTPS 設定がない場合は既定 URL の生成にも使用 |
| `deploy.provider.ssh.username` | 半角英字またはアンダースコアで始まるログイン名 | `ssh` を指定する場合に必須 | 接続先のログインユーザー |
| `deploy.provider.ssh.port` | 整数、1–65535 | `22` | SSH ポート |
| `deploy.provider.ssh.auth` | `key`、`password` | 任意。省略時は空でないパスワードがあればパスワード認証、なければ鍵認証 | `key` を明示すると同じ設定内のパスワードより優先 |
| `deploy.provider.ssh.password` | 空でない文字列 | パスワード認証で必須 | CR、LF、NUL を含まない UTF-8 で最大 1023 バイト |
| `deploy.provider.ssh.identityFile` | 空でないパス | 任意 | 秘密鍵。省略時は SSH エージェントまたは OpenSSH の既定鍵を使用 |
| `deploy.provider.ssh.knownHostsFile` | 空でないパス | 任意 | ホスト鍵ファイル。省略時は OpenSSH の既定位置を使用 |
| `deploy.provider.ssh.strictHostKeyChecking` | 真偽値 | `true` | 通常のデプロイでは `accept-new` を使用し、初回のホスト鍵を受け入れ、既知の鍵の変更を拒否。`false` で厳格な照合を無効化 |
| `deploy.provider.ssh.connectTimeoutSeconds` | 正の整数、秒 | `10` | SSH 接続のタイムアウト |
| `deploy.provider.remote` | オブジェクト | 任意 | 対象ディレクトリとエンジンの設定 |
| `deploy.provider.remote.baseDir` | Unix の絶対パス | `/opt/hai/apps` | ログインユーザーが書き込めるルート。パスの要素に `..` は使用不可 |
| `deploy.provider.remote.runtime` | `auto`、`docker`、`podman` | `auto` | サーバーのエンジン。`auto` は利用可能な Podman を優先 |
| `deploy.provider.remote.dockerMode` | `default`、`rootless` | 省略時は既定のエンジン選択規則を使用 | `rootless` には `runtime: docker` が必要。SSH ユーザー自身の Docker ソケットを使用 |

同じプロジェクトの初回リリース、部分更新、確認、回復では、同じホスト、ログインユーザー、エンジンストレージを使用します。SDK でリリースを段階的に実行する場合は、エンジンの明示、登録済みホスト鍵を含む `knownHostsFile` の絶対パス、鍵認証時の `identityFile` の絶対パスも必要です。 [段階的なリリースの対象要件](../function/deploy.ja.md#programmatic-release-verification)

<a id="public-entry"></a>

### Docker の公開入口

| パス | 型と値 | 必須条件と既定値 | 用途 |
| --- | --- | --- | --- |
| `deploy.provider.expose` | オブジェクト | Docker ターゲットで必須 | コンテナポート、ホストの待受、任意の HTTPS 設定 |
| `deploy.provider.expose.type` | `port` | `port` | ホストポートを公開 |
| `deploy.provider.expose.containerPort` | 整数、1–65535 | `3000` | コンテナポートの既定値。成果物に記録されたロールのポートが優先 |
| `deploy.provider.expose.hostPort` | 整数、1–65535 | 必須 | ホストの HTTP ポート。Hai が証明書を管理する場合は HTTPS ポートと別にする |
| `deploy.provider.expose.hostAddress` | 具体的な IPv4 または IPv6 アドレス | `publicUrl` とセット | 外部 HTTPS ゲートウェイの転送先。ワイルドカードのアドレスは使用不可 |
| `deploy.provider.expose.publicUrl` | HTTPS オリジン、最大 300 文字 | `hostAddress` とセット。`https` とは排他 | 公開スキーム、ホスト、任意のポート。末尾のルートスラッシュは可。認証情報、アプリのパス、クエリ、フラグメントは不可 |
| `deploy.provider.expose.https` | オブジェクト | 任意。`publicUrl` とは排他 | ターゲット上で Hai が TLS を管理 |
| `deploy.provider.expose.https.type` | `files`、`letsencrypt` | `https` を設定する場合に必須 | 既存の PEM をコピーするか、Certbot で証明書を取得・更新 |
| `deploy.provider.expose.https.domain` | DNS 名、最大 253 文字 | `https` を設定する場合に必須 | 証明書と公開ホストの識別。Let’s Encrypt では公開ドメインを 1 つ指定 |
| `deploy.provider.expose.https.port` | 整数、1–65535 | `443` | ホストの HTTPS ポート |
| `deploy.provider.expose.https.redirectHttp` | 真偽値 | `true` | 通常の HTTP リクエストを 308 で転送。ヘルスチェックと ACME チャレンジには専用の規則を適用 |
| `deploy.provider.expose.https.certificateFile` | 空でないパス | `files` で必須 | ドメインに一致する PEM 証明書チェーン。絶対パスまたはプロジェクトルートからの相対パス |
| `deploy.provider.expose.https.privateKeyFile` | 空でないパス | `files` で必須 | 証明書に対応する暗号化されていない PEM 秘密鍵。パスの基準は証明書と同じ |
| `deploy.provider.expose.https.email` | メールアドレス | `letsencrypt` で必須 | ACME アカウントの連絡先 |
| `deploy.provider.expose.https.acceptTerms` | `true` | `letsencrypt` で必須 | 利用規約に同意して設定。HTTP-01 では `hostPort: 80` が必要 |
| `deploy.provider.trustedEdgeProxies` | IPv4、IPv6、CIDR の配列、最大 1000 件 | 任意 | Hai の Nginx が転送情報を信頼する接続元。Rootless 転送後など、コンテナから見えるアドレスを指定 |

公開パスは成果物の `webBasePath` を使います。パスを変更する場合はイメージを再ビルドします。公開ドメイン、待受アドレス、TLS、プロキシ構成を変更する場合は、全体デプロイ用のパッケージを作り直します。 [Web パスとリリース構成（中国語）](delivery.ja.md#subpath)

<a id="services"></a>

### クラウドミドルウェアのプロビジョニング

`deploy.services` と各サービスオブジェクトは任意です。プロビジョナーを設定する場合、該当行の項目はすべて必須で既定値はありません。メールアドレス以外の値は空でない文字列です。アプリが選択したクラウドリソースの認証情報を用意します。

| パス | 型と値 | 用途 |
| --- | --- | --- |
| `deploy.services.db.provisioner`、`deploy.services.db.apiKey` | `neon`、文字列 | Neon PostgreSQL を作成または再利用 |
| `deploy.services.cache.provisioner`、`deploy.services.cache.email`、`deploy.services.cache.apiKey` | `upstash`、メールアドレス、文字列 | Upstash Redis を作成または再利用。新規インスタンスは AWS `us-east-1` と TLS を使用。既存のインスタンスは元のリージョンを維持 |
| `deploy.services.storage.provisioner`、`deploy.services.storage.accountId`、`deploy.services.storage.apiToken`、`deploy.services.storage.accessKeyId`、`deploy.services.storage.secretAccessKey` | `cloudflare-r2`、文字列 4 件 | Cloudflare アカウントと API トークンで R2 バケットを管理し、アクセスキーで S3 API に接続 |
| `deploy.services.email.provisioner`、`deploy.services.email.from`、`deploy.services.email.apiKey` | `resend`、メールアドレス、文字列 | Resend を再利用。検証済みドメインの送信元と、ドメイン一覧を取得できる API キーを使用 |
| `deploy.services.sms.provisioner`、`deploy.services.sms.signName`、`deploy.services.sms.accessKeyId`、`deploy.services.sms.accessKeySecret` | `aliyun`、文字列 3 件 | 有効な Alibaba Cloud SMS と承認済みの署名を再利用。初期化は空値を検査。権限は実際の送信で確認 |

既存のデータベース、Redis、ストレージなどには、各モジュールの実行時設定と環境変数を使用します。プロビジョナーは Docker と Vercel の両方で利用できます。 [実行環境と外部サービス（中国語）](delivery.ja.md#roles)

<a id="container"></a>

### コンテナの追加設定

| パス | 型と値 | 必須条件と既定値 | 用途 |
| --- | --- | --- | --- |
| `deploy.container` | オブジェクト | 任意 | Docker の自己ホスト型 S3 と Compose の設定を格納 |
| `deploy.container.s3Engine` | `rustfs`、`minio` | `rustfs` | 同梱する S3 の実装を選択。アプリは `storage.type: s3` を使う |
| `deploy.container.compose` | オブジェクト | 任意。Docker ターゲットのみ | 既存のアプリロールに Compose 設定を追加 |
| `deploy.container.compose.services` | オブジェクト | `compose` を使う場合に必須 | 構成に存在する `serv` と `web` を指定。各ロールは任意 |
| `deploy.container.compose.services.serv.extra_hosts` | ホスト名を IPv4 または IPv6 に対応付けるオブジェクト | 任意 | バックエンドコンテナの名前解決を追加 |
| `deploy.container.compose.services.web.extra_hosts` | ホスト名を IPv4 または IPv6 に対応付けるオブジェクト | 任意 | ブラウザー向けサイトのコンテナの名前解決を追加 |

ホスト名は最大 253 文字で、大文字小文字を区別せず一意である必要があります。予約名は `localhost`、`serv`、`web`、`gateway`、`certbot`、`db`、`cache`、`storage`、`vecdb`、`ldap`、`email`、`sms` です。ロールの有無は成果物が記録する全体構成から判定します。部分ビルドでも、存在する他のロールの設定を保持できます。

<a id="configuration-examples"></a>

## 設定例

各 YAML は `deploy` オブジェクトの全体です。CLI では JSON に変換し、プロジェクトルートの `hai.json` の `deploy` に入れます。`build` などの既存セクションは残します。ドメイン、パス、メールアドレスは実際の値に置き換えます。

<a id="offline-http"></a>

### テスト環境向けの HTTP オフラインパッケージを作る

`orders` の完全なイメージ成果物を用意し、対象の Linux ホストで `8080` を公開します。この設定ではコンテナのポートの既定値 `3000` を使います。デプロイモードに `test` を選ぶと、ターゲットのプロジェクト名は `orders-test` になります。

```yaml schema=@h-ai/deploy:DeployConfigSchema
environment: test
provider:
  type: docker-ssh
  expose:
    hostPort: 8080
```

`.env.test` を用意してから `hai deploy --env test --plan` を実行し、プロジェクト、ビルド成果物、ポートを確認します。オフライン配布では `--yes --bundle-only` を付けます。対象で適用した後、ホストの HTTP ポート `8080` からアプリのヘルスチェックにアクセスします。オンライン転送時は、`.env.test.local` に `HAI_DEPLOY_PROVIDER_SSH_HOST`、`HAI_DEPLOY_PROVIDER_SSH_USERNAME` と使用する認証方法の設定を追加します。 [オフライン配布の手順](../function/deploy.ja.md#offline-delivery)

<a id="rootless-docker-external-https"></a>

### Rootless Docker を既存の HTTPS ゲートウェイ経由で公開する

同一ホスト上のゲートウェイで `https://app.example.com` から `http://127.0.0.1:18070` に転送します。SSH ユーザーは自身の Rootless Docker サービスを実行でき、設定したディレクトリに書き込める必要があります。

```yaml schema=@h-ai/deploy:DeployConfigSchema
environment: prod
provider:
  type: docker-ssh
  ssh:
    host: deployment.example.com
    username: deploy
  remote:
    baseDir: /home/deploy/hai-apps
    runtime: docker
    dockerMode: rootless
  expose:
    hostAddress: 127.0.0.1
    hostPort: 18070
    publicUrl: https://app.example.com
```

ゲートウェイの証明書とドメインを用意し、Host、クライアントアドレス、スキームの各ヘッダーを設定します。Hai の Nginx が転送されたスキームを信頼する必要がある場合は、コンテナから実際に見えるゲートウェイのアドレスを `trustedEdgeProxies` に設定します。`hai deploy --env prod --plan` で両方の入口を確認します。全体をデプロイした後に、公開ドメインからヘルスチェックとログイン時のリダイレクトを確認します。 [ゲートウェイの設定と確認（中国語）](delivery.ja.md#gateway)

<a id="managed-https"></a>

### ターゲットで HTTPS 証明書を設置または取得する

隔離ネットワーク内の `orders` に既存の証明書を設置するには、`orders.example.com` に対応する PEM 証明書チェーンと秘密鍵を用意し、`8080` と `443` が使えるようにします。パッケージ作成時に証明書を検査し、ファイルを非公開アーカイブにコピーします。

```yaml schema=@h-ai/deploy:DeployConfigSchema
provider:
  type: docker-ssh
  expose:
    hostPort: 8080
    https:
      type: files
      domain: orders.example.com
      certificateFile: certs/fullchain.pem
      privateKeyFile: certs/privkey.pem
```

公開 DNS があり CA に通信できる場合は Let’s Encrypt を利用できます。事前にドメインをターゲットに向け、`80` と `443` を公開します。例のメールアドレスを実際の連絡先に置き換え、利用規約に同意してから設定します。

```yaml schema=@h-ai/deploy:DeployConfigSchema
provider:
  type: docker-ssh
  expose:
    hostPort: 80
    https:
      type: letsencrypt
      domain: orders.example.com
      email: ops@example.com
      acceptTerms: true
```

全体をデプロイした後、クライアントから証明書、実際のヘルスチェック、通常の HTTP リクエストのリダイレクトを確認します。秘密鍵、証明書の発行状態、証明書を含むリリース資料は非公開で管理します。 [証明書の発行と切り替え（中国語）](delivery.ja.md#certificate)

<a id="container-host-mapping"></a>

### バックエンドから社内データベースの既存名を解決する

`orders` の成果物には `serv` が含まれています。既存のデータベースの名前をターゲットネットワーク内の特定のプライベート IP に解決する必要がある場合は、全体デプロイにホスト名のマッピングを追加します。データベース接続と TLS 検証で同じ名前を使い続けられます。

```yaml schema=@h-ai/deploy:DeployConfigSchema
provider:
  type: docker-ssh
  expose:
    hostPort: 8080
container:
  compose:
    services:
      serv:
        extra_hosts:
          db.intranet.example: 192.0.2.25
```

例の IP を実際に到達できるアドレスに置き換えます。アプリの実行環境にデータベースのホストと認証情報を設定します。全体をデプロイした後、バックエンドコンテナから名前解決を確認し、データベースを使用するリクエストを実行します。 [データベースの実行時設定](reldb.ja.md)

<a id="vercel-prebuilt"></a>

### ビルド済みサイトを Vercel に配布する

Vercel アダプターを使って `.vercel/output` を生成します。実際のトークンを `.env.prod.local` の `HAI_DEPLOY_PROVIDER_TOKEN` に設定します。このアプリは PostgreSQL を使うため、Neon プロビジョナーを設定します。Neon のキーは `HAI_DEPLOY_SERVICES_DB_APIKEY` で渡します。プレースホルダーは設定の読み込み時に展開されます。SDK で直接初期化する場合は、展開後の値を渡します。

```yaml schema=@h-ai/deploy:DeployConfigSchema
environment: prod
provider:
  type: vercel
  token: "${HAI_DEPLOY_PROVIDER_TOKEN}"
services:
  db:
    provisioner: neon
    apiKey: "${HAI_DEPLOY_SERVICES_DB_APIKEY}"
```

`hai deploy --env prod --plan` で `serviceDir` を確認し、ビルド済みの出力を検証します。オンライン配布時には、検出されたデータベースのリソースを作成または再利用します。デプロイ ID と状態を Vercel で確認し、公開ネットワークからデータベースを使うページにアクセスします。 [プラットフォームのデプロイ結果](../data/deploy.ja.md#deployment-results)

<a id="http-rate-limit-deployment"></a>

### HTTP レート制限を有効にした Serv または Kit をデプロイする

アプリの `config/_serv.yml` または `config/_kit.yml` に `http.rateLimit` を設定し、アプリの起動時にアトミックに更新できるレート制限ストアを注入します。複数のインスタンスで同じ Redis、名前空間、上限を使用します。Hai が管理する内部入口では `http.trustedProxies: auto` を使用できます。独自の入口を管理する場合は実際のプロキシの IP または CIDR を指定します。同じクライアントから公開ドメイン経由で異なるインスタンスにリクエストし、同じ上限が適用されることを確認します。 [Serv のレート制限例](serv.ja.md#rate-limit-config-example) · [Kit のレート制限例](kit.ja.md#rate-limit-config-example)
