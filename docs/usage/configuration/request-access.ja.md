# 接続元、時間帯、パスと通信

[简体中文](request-access.md) · [English](request-access.en.md) · [日本語](request-access.ja.md) · [設定一覧](README.ja.md)

[適用先を選ぶ](#entry) · [ルートの規則を試す](#rules) · [接続元 IP を確認する](#proxy) · [別の YAML を配布する](#file) · [拒否の原因を調べる](#diagnostics) · [ポリシーを検証する](#tests)

<a id="entry"></a>

## 適用先を選ぶ

API は `_serv.yml`、SvelteKit は `_kit.yml` の HTTP 設定から `http.access` を渡します。業務権限は別に確認します。

`_serv.yml` で連携ネットワークから平日に送る POST を対象にします。プロキシ経由で Serv に届くパスが設定と一致することを確認してください。

```yaml schema=@h-ai/serv:ServConfigSchema
http:
  trustedProxies: auto
  access:
    rules:
      - id: partner-sync
        paths: [/api/v1/external/sync]
        methods: [POST]
        allowIps: [192.0.2.0/24]
        timezone: Asia/Shanghai
        windows:
          - { days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' }
```

SvelteKit では `_kit.yml` に対応するルールを設定します。この例ではトランスポート暗号化を無効にしています。テスト前にクライアントと合わせてください。

```yaml schema=@h-ai/kit:KitConfigSchema
http:
  trustedProxies: auto
  access:
    rules:
      - id: partner-api
        paths: [/yyy/api/v1/external/**]
        allowIps: [192.0.2.0/24]
        timezone: Asia/Shanghai
        windows:
          - { days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' }
transport: false
```

[serv](serv.ja.md) · [kit](kit.ja.md)

<a id="rules"></a>

## ルートの規則を試す

対象パスと隣接パス、時間帯の内外を検証します。暗号化指定を省略するとホストの通信設定と除外が適用されます。外部連携のパスは管理 API と分けます。

トランスポート暗号化を使うサービスでは、各ルールを対象のパスに限定します。外部連携用と暗号化必須の内部ルートを比較してください。どちらもリソースへの権限確認が必要です。

```yaml schema=@h-ai/serv:ServConfigSchema
transport:
  keyExchangePath: /api/v1/_hai/key-exchange
http:
  access:
    rules:
      - id: partner-sync
        paths: [/api/v1/external/**]
        encryption: disabled
        allowIps: [192.0.2.0/24]
        timezone: Asia/Shanghai
        windows:
          - { days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' }
      - id: management
        paths: [/api/v1/internal/**]
        encryption: required
```

[core](core.ja.md)

<a id="proxy"></a>

## 接続元 IP を確認する

直前のプロキシは `http.trustedProxies` に設定します。`trustedEdgeProxies` は生成された Nginx に適用されます。信頼できる IP が得られない場合、アドレス条件は拒否されます。

生成したゲートウェイでは、サンプルのアドレスを実際に接続する前段のアドレスに置き換えます。ポリシーを適用する前に解決されたクライアントアドレスを確認してください。

```yaml schema=@h-ai/deploy:ProviderConfigSchema
type: docker-ssh
expose: { hostPort: 18080, containerPort: 3000 }
trustedEdgeProxies: [192.0.2.10/32]
```

[serv](serv.ja.md)

<a id="file"></a>

## 別の YAML を配布する

`http.access: { file: ./config/security/request-access.yml }` を指定します。`rules` をファイルに移し、`transport` はホスト設定に残します。マウントを確認して再起動します。

`config/security/request-access.yml` にはポリシーだけを保存します。同じ許可時間内に、許可アドレスと個別に拒否した `192.0.2.7` で確認します。

```yaml schema=@h-ai/core:RequestAccessPolicySchema
rules:
  - id: partner-read
    paths: [/api/v1/external/**]
    methods: [GET, HEAD]
    allowIps: [192.0.2.0/24, '2001:db8::/32']
    denyIps: [192.0.2.7]
    timezone: Asia/Shanghai
    windows:
      - { days: [1, 2, 3, 4, 5], start: '09:00', end: '18:00' }
  - id: scheduled-sync
    paths: [/api/v1/sync]
    methods: [POST]
    allowIps: [198.51.100.8]
```

Serv のプロセス環境からファイルを参照します。コンテナでは内部から読み取れるパスが必要です。起動時の設定を変更したらサービスを再起動します。

```dotenv
HAI_SERV_HTTP_ACCESS='{"file":"./config/security/request-access.yml"}'
HAI_KIT_HTTP_ACCESS='{"file":"./config/security/request-access.yml"}'
```

[deploy](deploy.ja.md)

<a id="diagnostics"></a>

## 拒否の原因を調べる

ゲートウェイとサービスが見るパスを比較します。接続元、時間帯、通信、資源の認可の順に調べます。

[core](core.ja.md)

<a id="tests"></a>

## ポリシーを検証する

再起動後に許可と拒否の双方を再確認し、日付をまたぐ時間帯と最大容量も試します。

[core](core.ja.md)
