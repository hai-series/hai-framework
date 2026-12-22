# フィードバック、通知、監査、ジョブ

[简体中文](operations.md) · [English](operations.en.md) · [日本語](operations.ja.md) · [設定一覧](README.ja.md)

[フィードバックを受け付ける](#feedback) · [通知の配信を確認する](#delivery) · [監査記録を保持する](#audit) · [定期処理の結果を照合する](#leases)

<a id="feedback"></a>

## フィードバックを受け付ける

`_feedback.yml` にアプリごとの `appId` を設定します。投稿者が本文と添付を送った後、担当者が同じ ID を開きます。上限の変更前にファイル単位、合計、通信容量を照合します。

固定のアプリ ID で初期化し、同じ ID で投稿を読み出します。添付情報と実際のファイル内容を分けて確認してください。

```yaml schema=@h-ai/feedback:FeedbackConfigSchema
appId: orders
```

[feedback](feedback.ja.md) · [api-contract](api-contract.ja.md)

<a id="delivery"></a>

## 通知の配信を確認する

`_reach.yml` に配信先と通知停止時間を設定します。キュー ID を保存して遅延分を追跡します。結果が不明なら再投入前に配信先で確認します。

HTTP プロバイダーは検証用の宛先で試します。Reach の返す識別子と受信側の記録を照合してください。

```yaml schema=@h-ai/reach:ReachConfigSchema
providers:
  - name: business-hook
    type: api
    url: https://notify.example.invalid/events
    method: POST
    timeout: 10000
    redirect: error
    idempotent: false
queue: { maxAttempts: 5, retryDelayMs: 60000, maxRetryDelayMs: 3600000 }
dnd: { enabled: false, strategy: discard, start: '00:00', end: '00:00' }
```

メールや SMS では名前付きプロバイダーを選び、配信結果をプロバイダー側でも確認します。キューへの登録後に配信が失敗する場合があります。

```yaml schema=@h-ai/reach:ReachConfigSchema
providers:
  - name: email
    type: smtp
    host: smtp.example.invalid
    port: 465
    secure: true
    user: ${SMTP_USER}
    pass: ${SMTP_PASSWORD}
    from: noreply@example.invalid
  - name: sms
    type: aliyun-sms
    accessKeyId: ${ALIYUN_ACCESS_KEY_ID}
    accessKeySecret: ${ALIYUN_ACCESS_KEY_SECRET}
    signName: example-sign
    endpoint: dysmsapi.aliyuncs.com
    templateCodes:
      order-ready-sms: SMS_100000003
templates:
  - name: order-ready
    provider: email
    subject: 'Order {orderId}'
    body: 'Order {orderId} is ready.'
  - name: order-ready-sms
    provider: sms
    body: 'Order {orderId} is ready.'
```

[reach](reach.ja.md)

<a id="audit"></a>

## 監査記録を保持する

注文イベントを保存し、業務 ID で検索します。削除前にバックアップを検証します。`_audit.yml` で有効にした保存先や通知先の接続を確認します。

書き込みと読み取りを別々に行います。保存されたフィールドをプライバシー設定と照合してください。

```yaml schema=@h-ai/audit:AuditInitConfigSchema
capture:
  enabled: true
  includeReads: false
privacy:
  enabled: true
  fields: [customerPhone]
backup:
  enabled: false
alerts:
  enabled: false
```

削除スケジュールを有効にする前にテストデータで最低保持期間を確認します。

```yaml schema=@h-ai/audit:AuditInitConfigSchema
retention:
  enabled: true
  minDays: 90
```

対象のタイムゾーンでバックアップを予約します。テスト用アーカイブでバッチ件数と 1 件あたりの上限を確認します。

```yaml schema=@h-ai/audit:AuditInitConfigSchema
backup:
  enabled: true
  batchSize: 200
  maxRecordBytes: 1048576
  schedule:
    enabled: true
    cron: '0 2 * * *'
    timezone: Asia/Shanghai
```

条件に一致するイベントでアラートが出ることを確認し、通知を有効にする前に 1 回あたりの上限を確認します。

```yaml schema=@h-ai/audit:AuditInitConfigSchema
alerts:
  enabled: true
  maxNotificationsPerCheck: 100
  rules:
    - id: login-failures
      actions: [auth.login]
      outcomes: [failure, denied]
      minimumSeverity: info
      severity: warning
      threshold: 10
      windowSeconds: 300
      targets:
        - id: security-mailbox
          provider: email
          to: security@example.com
  schedule:
    enabled: true
    cron: '* * * * *'
    timezone: Asia/Shanghai
```

アプリ独自のユーザーテーブルでは実際の列名に対応付け、既知のアカウントのイベントを検索します。

```yaml schema=@h-ai/audit:AuditInitConfigSchema
userTable: app_users
userIdColumn: id
userNameColumn: display_name
```

[audit](audit.ja.md)

<a id="leases"></a>

## 定期処理の結果を照合する

スケジュール、タイムゾーン、リースを確認します。ログがなければ実行 ID で照会し、業務結果の確認後にログを復旧します。再実行による重複に注意します。

データベースを共有するワーカーごとに異なる `nodeId` を割り当てます。`leaseMs` は 60 秒、`tickInterval` は 1 秒で、記述単位はミリ秒です。再試行する前に業務レコードと実行ログを照合します。

```yaml schema=@h-ai/scheduler:SchedulerConfigSchema
enableDb: true
tickInterval: 1000
leaseMs: 60000
nodeId: orders-worker-1
maxLogs: 10000
retentionDays: 30
```

[scheduler](scheduler.ja.md)
