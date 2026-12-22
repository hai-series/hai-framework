# Feedback, delivery, audit and jobs

[简体中文](operations.md) · [English](operations.en.md) · [日本語](operations.ja.md) · [Configuration index](README.en.md)

[Collect feedback](#feedback) · [Check notification delivery](#delivery) · [Retain audit evidence](#audit) · [Reconcile scheduled work](#leases)

<a id="feedback"></a>

## Collect feedback

Give each application an `appId` in `_feedback.yml`. Test a message and attachment as the author, then open the same ID with a support account. Compare per-file, total and transport budgets before increasing a limit.

Initialize the host with a stable application ID. Query a submitted item under that same ID and check the attachment metadata separately from the file contents.

```yaml schema=@h-ai/feedback:FeedbackConfigSchema
appId: orders
```

[feedback](feedback.en.md) · [api-contract](api-contract.en.md)

<a id="delivery"></a>

## Check notification delivery

Set providers and quiet hours in `_reach.yml`. Retain the queue ID and check delayed attempts. Confirm uncertain deliveries with the provider before requeueing.

Test the HTTP provider with a controlled receiver. Compare the identifier returned by Reach with the record at the receiver.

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

For email or SMS, choose a named provider and check the delivery report at that provider. A queued notification can still fail after the initial call.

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

[reach](reach.en.md)

<a id="audit"></a>

## Retain audit evidence

Write an order event, query by its business ID, then verify the backup before cleanup. Check storage and notification dependencies only for the features you enable in `_audit.yml`.

Capture a write and a read separately. Compare the stored fields with the configured privacy rules.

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

Use a test dataset to check the minimum retention window before enabling a cleanup schedule.

```yaml schema=@h-ai/audit:AuditInitConfigSchema
retention:
  enabled: true
  minDays: 90
```

Schedule backups in the intended time zone. Test the batch and record size limits on a sample archive.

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

Check that a matching event triggers an alert and inspect the limit per check before enabling notifications.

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

For an application-owned user directory, map identifiers to the actual columns and look up an event from a known account.

```yaml schema=@h-ai/audit:AuditInitConfigSchema
userTable: app_users
userIdColumn: id
userNameColumn: display_name
```

[audit](audit.en.md)

<a id="leases"></a>

## Reconcile scheduled work

Check the schedule, time zone and lease. For a missing log, query the occurrence ID. Repair logging after confirming the business result. A retry can repeat a completed operation.

Use a distinct `nodeId` for each worker sharing the database. Here `leaseMs` is 60 seconds and `tickInterval` is 1 second, both written in milliseconds. Compare the business record with the run log before retrying.

```yaml schema=@h-ai/scheduler:SchedulerConfigSchema
enableDb: true
tickInterval: 1000
leaseMs: 60000
nodeId: orders-worker-1
maxLogs: 10000
retentionDays: 30
```

[scheduler](scheduler.en.md)
