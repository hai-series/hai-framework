# @h-ai/storage 数据结构

[简体中文](storage.md) · [English](storage.en.md) · [日本語](storage.ja.md) · [README](../../../packages/storage/README.md)

[最小接入](../function/storage.md#quick-start) · [接口参考](../function/storage.md#api-reference) · [配置](../configuration/storage.md)

<a id="storage-数据结构"></a>

上传发票后，应用用对象键重新读取文件，并可查字节数、内容类型或业务元数据。文件的实际位置与生命周期由所选后端管理。

<a id="object-storage"></a>

## 对象存储

模块没有 SQL 表或 Redis 键。文件内容、MIME 类型和自定义属性保存到所选的本地目录或 S3 兼容存储。业务表可以用对象键指向其中的文件，例如保存用户头像的对象键。

| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `key` | `string` | 业务对象键，最多 1024 个 UTF-8 字节。S3 返回给应用的键已去掉配置的前缀 |
| `size` | `number` | 文件字节数 |
| `contentType` | `string` | MIME 类型，上传时可指定 |
| `lastModified` | `Date` | 修改时间。S3 上传回执用应用收到成功响应的时间 |
| `etag` | `string`，可选 | 缓存校验标记。本地按大小和修改时间生成，S3 由服务端返回。内容校验用 `storage.checksum` |
| `metadata` | `Record<string, string>`，可选 | 上传时提供的业务属性 |

使用 S3 时，文件内容、MIME 类型和自定义属性写入配置的桶，保存多久及是否保留旧版本由桶的设置决定。S3 可按指定有效期生成访问链接。本地文件及 metadata 的路径见下方示例；内部 metadata 文件和上传临时文件不会列为业务对象。

<a id="example-data"></a>

### 文件的基本信息

调用 `storage.file.head("reports/order-42.txt")` 后，读取成功结果的 `data` 即可拿到 `FileMetadata`。下面摘录其中几个字段。

```json
{
  "key": "reports/order-42.txt",
  "size": 5,
  "contentType": "text/plain",
  "lastModified": "2026-11-17T00:00:00.000Z",
  "metadata": {
    "orderId": "order-42"
  }
}
```

这是一个 5 字节的文件。`lastModified` 在代码里是 `Date`，序列化为 JSON 后是 UTC 时间字符串。

<a id="listing-page"></a>

### 目录的一页结果

用 [`storage.dir.list`](../function/storage.md#directories) 查询 `{ prefix: 'reports/', delimiter: '/', maxKeys: 2 }`，假设该目录只有这个文件和一个有内容的子目录。下面是本地存储返回的 `ListResult`。

| 字段 | 类型 | 读取方式 |
| --- | --- | --- |
| `files` | `FileMetadata[]` | 本地按扩展名推断 MIME 类型，省略 `etag`。S3 的类型固定为 `application/octet-stream`，可能带 `etag`。两者都省略自定义 `metadata`，要读上传属性请另调 `head` |
| `commonPrefixes` | `string[]` | 按分隔符折叠的子路径。文件和子路径合计占用 `maxKeys` 个名额（1–1000，默认 1000） |
| `isTruncated` | `boolean` | `true` 表示还有下一页 |
| `nextContinuationToken` | `string`，可选 | 有下一页时，把此值传给 `continuationToken`，保持后端、前缀与分隔符不变 |

```json
{
  "files": [
    {
      "key": "reports/order-42.txt",
      "size": 5,
      "contentType": "text/plain",
      "lastModified": "2026-11-17T00:00:00.000Z"
    }
  ],
  "commonPrefixes": ["reports/2026/"],
  "isTruncated": false
}
```

### 一次读取打开的对象

`StorageFileRead` 是服务端在一次读取中拿到的对象。以 `reports/order-42.txt` 为例，`metadata` 包含上面的 5 字节和 MIME 类型，`stream` 逐块交付同一对象的字节。应用可据此校验类型或生成响应头。读完可调用 `close()`，决定跳过正文时也可立即调用它释放句柄或连接。

### 保存文件类型和业务属性的 JSON 文件

保存位置：对象所在目录下的 `.hai-storage-meta/<哈希>.meta.json`。

假设本地根目录是 `./data/storage`，对象键是 `reports/order-42.txt`：文件内容写入 `data/storage/reports/order-42.txt`，上传时指定的 MIME 类型和自定义属性写入 `data/storage/reports/.hai-storage-meta/<哈希>.meta.json`。`file.head()` 和 `file.getStreamWithMetadata()` 读取这个 metadata 文件，才能返回上传时的这些属性。例如：

```json
{
  "contentType": "text/plain",
  "metadata": {
    "orderId": "order-42"
  }
}
```

这个 metadata 文件记录 `text/plain` 和业务属性 `orderId: order-42`，不保存文件正文、大小或修改时间。上传时未提供这两项属性，metadata JSON 的内容就是 `{}`，不影响上传的文件正文。元数据文件名是 64 位十六进制 SHA-256 摘要。Windows 根据卷标识、文件 ID、修改时间和大小定位元数据。同名文件被删除后立即重建时，NTFS 可能沿用旧创建时间，因此 Windows 不将其计入摘要。其他平台仍按设备标识、inode、创建时间、修改时间和大小计算。请勿手动改名或编辑元数据文件。

同一个本地存储实例可以并行接收多个上传流。对同一目标路径，Storage 按准备完成的顺序逐个提交写入、复制或删除。每次提交前先确认当前文件，成功后只清理被替换或删除的那一版 metadata。例如，两个上传都成功且清理正常时，只保留最后提交的文件和它的 metadata。不同进程之间不共享这个队列。

若正文已写入或删除，但 metadata 清理失败，操作仍成功并记录警告，旧文件可能残留。Storage 不扫描历史残留，也不删除 `.hai-storage-meta/` 目录。当前文件缺少有效的 metadata 文件时，读取文件属性会报错。请保留与当前文件对应的记录。

用文件系统快照恢复时，请同时保留文件内容和 `.hai-storage-meta/`，并确保当前平台用于计算摘要的各项信息仍能匹配。普通文件复制即使带上 metadata 目录，也可能改变这些信息，导致 `file.head()` 无法找到对应文件。迁移到另一文件系统前，先暂停源端写入，再用 `file.head()` 读取类型和自定义属性，用 `file.getStream()` 读取内容。目标端用 `file.put()` 写入并重新生成 metadata 文件。

Windows 上，读取本地文件时会先在同一目录创建一个临时硬链接（`<随机编号>.upload.tmp`），打开后立即删除该链接。硬链接只是同一文件的另一个名称，不复制内容；已打开的流继续读取原文件，同时允许其他请求覆盖原键。文件系统必须支持硬链接，服务账号需要在对象目录创建和删除临时文件的权限。临时链接不作为业务文件列出。

<a id="windows-metadata"></a>

### Windows 本地对象升级到 1.0.0-rc.4

升级到 1.0.0-rc.4 时，如果 Windows 本地目录已有对象，先停止写入并备份整个目录。用旧版逐个导出对象键、正文、`contentType` 和 `metadata`，再用新版 `storage.file.put` 写入新目录。用 `head` 和 `get` 核对属性和正文后切换目录。回退时恢复旧版与原目录，另行核对切换后的写入。S3 和其他平台的本地目录不受影响。
