# @h-ai/storage API Reference

[简体中文](storage.md) · [English](storage.en.md) · [日本語](storage.ja.md) · [README](../../../packages/storage/README.en.md)

[Quick start](#quick-start) · [API reference](#api-reference) · [Configuration](../configuration/storage.en.md) · [Data structures](../data/storage.en.md)

[Write by key](#files) · [List objects](#directories) · [Sign a temporary upload URL](#signed-urls)

<a id="module-dependencies"></a>

## Dependencies

| Dependency | Purpose | When required | Setup order |
| --- | --- | --- | --- |
| Node.js | Run server file, directory, and signing APIs | When calling server APIs from `@h-ai/storage` | Call `storage.init()` at startup and begin file operations after it succeeds |
| `@h-ai/core` | Provide logging, errors, and result types | Installed with Storage | If the app uses Core to load configuration, load it before passing it to `storage.init()` |
| Writable local directory | Store local files and metadata | When `type: 'local'` | Give the app read and write access to the directory or its parent before initializing with `root` |
| S3-compatible storage | Store objects and issue presigned URLs | When `type: 's3'`. The AWS SDK is installed with Storage | Prepare the bucket and credentials before initializing. To create a missing bucket, grant permission and enable `createBucket` |
| Signing endpoint and storage CORS | Allow browsers to upload directly to object storage | When calling `@h-ai/storage/client` from a browser | Configure storage CORS and authorize the key on the server before issuing a URL. The browser can request the URL through `@h-ai/api-client` and pass it to the upload helper |

## Quick start

### Example

Run `pnpm add @h-ai/storage` in a Node project. Save this as `storage-demo.mts` and run `node storage-demo.mts`. The example writes to a newly created temporary directory.

```ts
import { storage } from '@h-ai/storage'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import process from 'node:process'

const root = await mkdtemp(join(tmpdir(), 'hai-storage-'))
try {
  // Start local storage with the temporary directory. Wait for success before writing.
  const opened = await storage.init({ type: 'local', root })
  if (!opened.success)
    throw new Error(opened.error.message)

  try {
    // Write UTF-8 text. On success, data contains object metadata.
    const key = 'reports/status.txt'
    const uploaded = await storage.file.put(key, new TextEncoder().encode('ready'), { contentType: 'text/plain' })
    if (!uploaded.success)
      throw new Error(uploaded.error.message)

    // Read the same object. On success, data is a Buffer. On failure, read error.
    const downloaded = await storage.file.get(key)
    if (!downloaded.success)
      throw new Error(downloaded.error.message)
    process.stdout.write(`${downloaded.data.toString('utf8')}\n`)
  }
  finally {
    // Close the Storage instance and check the cleanup result.
    const closed = await storage.close()
    if (!closed.success)
      throw new Error(closed.error.message)
  }
}
finally {
  await rm(root, { recursive: true, force: true })
}
```

The script prints `ready`. After closing Storage, it removes the directory it created. A long-running app opens a persistent directory or S3 bucket at startup and closes Storage on shutdown. [Storage backends](../configuration/storage.en.md)

The browser example imports API Client directly. Install both packages in the frontend project.

```sh
pnpm add @h-ai/storage @h-ai/api-client
```

```ts
import { apiClient } from '@h-ai/api-client'
import { storage } from '@h-ai/storage/client'

export async function uploadImage(key: string, file: File) {
  // 用相同的 Content-Type 请求签名和上传。
  const contentType = file.type || 'application/octet-stream'
  // Send the key and MIME type to the configured API. Success contains the upload URL and server-confirmed key. Read error on failure.
  const signed = await apiClient.storage.presignedUrls.createUpload({ key, contentType })
  if (!signed.success)
    throw new Error(signed.error.message)

  // 直接上传到对象存储，成功时返回服务端确认的对象 key。
  // Upload the original file to the signed URL with the signed MIME type. Success means the response accepted it. Read error on failure.
  const uploaded = await storage.client.uploadWithPresignedUrl(signed.data.url, file, { contentType })
  if (!uploaded.success)
    throw new Error(uploaded.error ?? 'Upload failed')
  return signed.data.key
}
```

<a id="features"></a>

## API Reference

Each section lists individual interfaces, then follows the calls through a task. Parameters and defaults describe the arguments; call examples show the invocation, and returns describe the result or successful data as noted below. Check `success` on `HaiResult` before reading `data`.

Import the module as in the quick start. Run server file, directory and presigning operations after initialization and before closure; `storage.checksum` and `storage.client` require no initialization. When a call returns HaiResult, check success before reading data and return the original failed result to the caller. Scenarios without a function declaration are fragments inside an async application function. Use isolated test data and explicit cleanup.

<a id="connection"></a>

### Connect and close: `storage`

Local directories and S3 use the same file API; the application owns startup and shutdown.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `storage.init(config)` | Open the selected backend | `config: StorageConfigInput` is required. Set `type` to `local` or `s3`. See [storage configuration](../configuration/storage.en.md) for backend fields and defaults | `void` | `await storage.init(config)` |
| `storage.close()` | Stop new operations and release the backend | None | `void` | `await storage.close()` |

Configuration and shared backend requirements are checked before replacement. A failed check leaves the current instance available. Call `storage.close()` to retire it immediately. Handle connection failures separately.

#### Scenario: Connect and close

```ts
// Fragment inside an async application function; return failed results to its caller.
// Initialize local storage at ./data/files-demo. Success enables access to its files. Return the failed result on failure.
const initResult = await storage.init({ type: 'local', root: './data/files-demo' })
if (!initResult.success)
  return initResult
// Close the local backend without arguments. Success has no data and files stay on disk. Return the failed result on failure.
const closeResult = await storage.close()
if (!closeResult.success)
  return closeResult
// saved files remain on disk
```

The input is a development directory. Closing releases the instance but preserves files; reconnect before continuing.

The output is successful HaiResult.data unless shown as a distinct result. publicUrl returns synchronously.

Consume or cancel opened streams. After a failed bulk delete, inspect error.ext.deleteMany before retrying: a key with an unknown outcome may already be deleted.

#### Scenario: Handle a failed shutdown before changing backends

```ts
const closed = await storage.close()
if (!closed.success) {
  const retried = await storage.close()
  if (!retried.success)
    throw new Error(retried.error.message)
}
```


<a id="files"></a>

### Read, write and copy files: `storage.file`

Identify files by object key. Read content, metadata or streams as needed; inspect per-item progress for batch deletion.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `storage.file.put(key, data, options?)` | Store file content and metadata | `key: string` and `data: StorageData` are required. Supply a string, Buffer, Uint8Array, or async byte stream. See [`UploadOptions`](#storage-file-options) for optional `options`. | `FileMetadata` | `await storage.file.put('report.txt', 'Hello')` |
| `storage.file.get(key, options?)` | Read the requested bytes into memory | `key: string` is required. See [`DownloadOptions`](#storage-file-options) for optional `options`. | `Buffer` | `await storage.file.get('report.txt')` |
| `storage.file.getStream(key, options?)` | Read a file as a stream | `key: string` is required. See [`DownloadOptions`](#storage-file-options) for optional `options`. | `AsyncIterable<Uint8Array>` | `await storage.file.getStream('report.txt')` |
| `storage.file.getStreamWithMetadata(key, options?)` | Open a full object and its metadata in one read | `key: string` is required. Pass an optional `options.signal` to cancel the read. | `StorageFileRead` or an open failure | `await storage.file.getStreamWithMetadata('report.txt')` |
| `storage.file.head(key)` | Read file metadata | `key: string`, required object key | `FileMetadata` | `await storage.file.head('report.txt')` |
| `storage.file.exists(key)` | Check file existence | `key: string`, required object key | `boolean` | `await storage.file.exists('report.txt')` |
| `storage.file.copy(sourceKey, destKey, options?)` | Copy to another object key | `sourceKey: string` and `destKey: string` are required source and destination keys. In `options?: CopyOptions`, `contentType` and `metadata` each replace the corresponding source field. Omitted fields are inherited · [`CopyOptions`](#storage-file-options) | `FileMetadata` | `await storage.file.copy('report.txt', 'backup/report.txt')` |
| `storage.file.delete(key)` | Delete a file | `key: string`, required object key | `void` | `await storage.file.delete('report.txt')` |
| `storage.file.deleteMany(keys)` | Delete files and report per-key progress | `keys: string[]`, required array of object keys to delete | `StorageDeleteResult` | `await storage.file.deleteMany(['a.txt', 'b.txt'])` |

<a id="storage-file-options"></a>

##### File options

`key` identifies the object, and `data` is the content to write. All option objects and their fields may be omitted. Read byte offsets start at zero.

`UploadOptions`

| Field | Type | Behavior |
| --- | --- | --- |
| `contentType` | `string` | Optional. Local storage infers it from the extension. The S3 service chooses it when omitted. |
| `metadata` | `Record<string, string>` | Custom string metadata returned by `storage.file.head(key)`. |
| `ifNoneMatch` | `"*"` | Write only if the key is absent. Use `{ ifNoneMatch: "*" }` to avoid overwriting an existing file. |
| `signal` | `AbortSignal` | Cancels the upload. |
| `cacheControl` | `string` | S3 only. Set `Cache-Control`, such as `max-age=3600`. |
| `contentDisposition` | `string` | S3 only. Set `Content-Disposition` to suggest a download file name. |

Read and copy options

| Field | Type | Behavior |
| --- | --- | --- |
| `DownloadOptions.rangeStart` | `number` | Inclusive start byte, from the beginning if omitted. |
| `DownloadOptions.rangeEnd` | `number` | Inclusive end byte, through the end of the file if omitted. |
| `DownloadOptions.signal` | `AbortSignal` | Cancels a read. It is the only option for `getStreamWithMetadata`. |
| `CopyOptions.contentType` | `string` | Destination content type. Inherits the source value when omitted. |
| `CopyOptions.metadata` | `Record<string, string>` | Destination metadata. Inherits the source value when omitted. |

`metadata` holds application-defined string values that `head` can read after upload. Local infers an omitted `contentType` from the file extension. S3 accepts `cacheControl: "max-age=3600"` for caching and `contentDisposition: 'attachment; filename="report.txt"'` for the downloaded filename.

Local reserves the `.hai-storage-meta` directory and any path segment ending in `.upload.tmp`. An application key such as `report.meta.json` can be used as an ordinary object. Metadata reads require the record for the current file identity. [Local metadata storage](../data/storage.en.md)

#### Scenario: Read, write and copy files

```ts
// Fragment inside an async application function; return failed results to its caller.
// Write hello as text at the report key. Success metadata has size 5 bytes. Return the failed result on write failure.
const savedResult = await storage.file.put('demo/report.txt', 'hello', { contentType: 'text/plain' })
if (!savedResult.success)
  return savedResult
const saved = savedResult.data
// saved describes key demo/report.txt and size 5.
// Check the newly written report. Success returns true. Return the failed result on lookup failure.
const existsResult = await storage.file.exists('demo/report.txt')
if (!existsResult.success)
  return existsResult
existsResult.data // true
// Read metadata for the report key. Success returns the same key and size 5. Return the failed result if missing or unavailable.
const metadataResult = await storage.file.head('demo/report.txt')
if (!metadataResult.success)
  return metadataResult
const metadata = metadataResult.data // same key and size
// Read all bytes at the report key and decode to hello. Return the failed result on read failure.
const getResult = await storage.file.get('demo/report.txt')
if (!getResult.success)
  return getResult
getResult.data.toString('utf8') // 'hello'
// Read three bytes at zero-based offsets 1 through 3. They decode to ell. Return the failed result on read failure.
const sample = await storage.file.get('demo/report.txt', { rangeStart: 1, rangeEnd: 3 })
if (!sample.success)
  return sample
sample.data.toString('utf8') // 'ell'
// Open a byte stream for the report key. Return the failed result on open failure. Later I/O can throw during iteration.
const streamResult = await storage.file.getStream('demo/report.txt')
if (!streamResult.success)
  return streamResult
const stream = streamResult.data
let byteCount = 0
for await (const bytes of stream)
  byteCount += bytes.byteLength
// byteCount === 5; stream iteration can throw on later I/O failure
// Open the report and its MIME type in one read. Return the failed result if opening fails.
const openedResult = await storage.file.getStreamWithMetadata('demo/report.txt')
if (!openedResult.success)
  return openedResult
const opened = openedResult.data
try {
  if (opened.metadata.contentType === 'text/plain') {
    // The stream yields five bytes in total. Iteration can throw on I/O failure.
    for await (const bytes of opened.stream) void bytes.byteLength
  }
} finally {
  // Release the file handle or connection even if the MIME check fails.
  await opened.close()
}
// Copy the report to demo/copy.txt. Success returns the new object's metadata. Return the failed result on failure.
const copyResult = await storage.file.copy('demo/report.txt', 'demo/copy.txt')
if (!copyResult.success)
  return copyResult
copyResult.data // metadata for the new key
// Delete the original report key. Success has no data. Return the failed result on failure.
const deleteResult = await storage.file.delete('demo/report.txt')
if (!deleteResult.success)
  return deleteResult
// Pass the copied key in an array. Success returns a deletion summary. A partial failure includes progress and Return the failed result.
const deletedResult = await storage.file.deleteMany(['demo/copy.txt'])
if (!deletedResult.success)
  return deletedResult
const deleted = deletedResult.data // per-key deletion progress
// Check the copied key after deletion. The result is false if it was not recreated. Return the failed result on failure.
const existsResult2 = await storage.file.exists('demo/copy.txt')
if (!existsResult2.success)
  return existsResult2
existsResult2.data // false after confirmed deletion
```

UTF-8 hello is five bytes. Chunk boundaries vary, and stream iteration can fail after the initial result. Inspect confirmed batch deletions rather than assuming Promise completion means every key was removed.

Local `file.put()` and `file.copy()` capture the supplied `contentType` and `metadata` at invocation. Later changes to the options do not affect the write or its receipt. Omitted copy options inherit the values from the source version being copied.

For S3, `file.put()` returns the byte count and submitted metadata for that write, plus the ETag when the service supplies it. The receipt uses `application/octet-stream` when the request omits the content type. Its `lastModified` records when the application received the successful response. Use `file.head()` to query the object currently at that key and its service-reported timestamp.

`file.getStreamWithMetadata()` opens a full object. S3 takes the headers and body from one GET response. Local reads the bytes and the matching metadata record for the same open file. Local objects require a valid metadata record. Call `close()` to release an unread or partially read stream, or pass a `signal` to cancel.

To abandon a download, abort its signal or call `return()` on its iterator to release the connection, even before reading the first chunk. When copying, setting only `contentType` or `metadata` preserves the other field from the source. For an S3 copy with overrides, Storage checks the source ETag before applying the changes. If the check fails, read the source again before retrying.

With Local storage, `file.head()` and `file.copy()` require the metadata record tied to the file's identity. When moving objects, export their bytes and metadata and write them to the destination with `file.put()`. [Local backup and recovery](../data/storage.en.md)

#### Scenario: Inspect partial deletion and retry failed keys only

```ts
const result = await storage.file.deleteMany(['a.txt', 'b.txt'])
if (!result.success) {
  const progress = result.error.ext?.deleteMany
  const knownFailures = progress?.failures.filter(item => item.outcome === 'failed' && item.retryable) ?? []
}
```

#### Scenario: Request a signed upload URL from an authorized endpoint

```ts
import { apiClient } from '@h-ai/api-client'

const result = await apiClient.storage.presignedUrls.createUpload({ key: 'avatar.png' })
if (!result.success)
  throw new Error(result.error.message)
```

#### Scenario: Validate object keys before requesting deletion

```ts
import { StorageDeleteFilesInputSchema } from '@h-ai/api-contract/storage'
import { StorageKeySchema } from '@h-ai/storage/schemas'

const key = StorageKeySchema.safeParse('users/u1/report.pdf')
if (key.success) {
  const input = StorageDeleteFilesInputSchema.parse({
    keys: [key.data]
  })
}
```

<a id="key-validation"></a>

### Validate object keys and prefixes: `storage.getKeyIssue`

Import `storage` from `@h-ai/storage/schemas` and call `storage.getKeyIssue()` on the original input. This entry also provides key and prefix schemas, loads no provider, and requires no initialization. The Node root, browser entry and `/client` expose the same method.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `storage.getKeyIssue(key, allowEmpty?)` | Check an object key or listing prefix | Required `key: string` is the original input. `allowEmpty: boolean` defaults to `false`; `true` permits an empty string as a listing prefix, while whitespace-only input remains invalid. | Returns `undefined` when valid, otherwise `empty`, `tooLong`, `characters` or `segments`. Does not throw business errors. | `storage.getKeyIssue('../private.txt')` |
| `StorageKeySchema.safeParse(key)` | Validate a nonempty object key | Required `key: string`, at most 1024 UTF-8 bytes. Rejects absolute paths, backslashes, control characters and dot path segments. | Zod result: success preserves the original key in `data`; read `error` on failure. | `StorageKeySchema.safeParse('reports/february.pdf')` |
| `StoragePrefixSchema.safeParse(prefix)` | Validate a listing prefix | Required `prefix: string` follows the same syntax and allows an empty string or a partial filename. | Zod result; the prefix is not normalized. | `StoragePrefixSchema.safeParse('reports/fe')` |

#### Scenario: Check object keys and directory prefixes

These inputs represent an unsafe path, an empty object key, an all-objects listing prefix, and a valid report path.

```ts
import { StorageKeySchema, StoragePrefixSchema, storage } from '@h-ai/storage/schemas'

// A dot path segment is invalid: returns 'segments'. Reject this object key.
const invalid = storage.getKeyIssue('../private.txt')
// An object key must be nonempty: returns 'empty'.
const empty = storage.getKeyIssue('')
// true permits an empty listing prefix: returns undefined, without granting list access.
const prefixIssue = storage.getKeyIssue('', true)
// Valid report path: success is true and data preserves the original key.
const key = StorageKeySchema.safeParse('reports/february.pdf')
// Valid partial prefix: success is true and data is 'reports/fe'.
const prefix = StoragePrefixSchema.safeParse('reports/fe')
```

`undefined` means that shared syntax validation passed. The application must still check permissions and directory boundaries; LocalProvider additionally rejects reserved internal names. Schema results are Zod results, rather than `HaiResult`.

<a id="directories"></a>

### Browse and clean a prefix: `storage.dir`

Directories are object-key prefixes. List them in pages and authorize the full prefix before deletion.

Local and S3 require an integer `maxKeys` from 1 to 1000. Prefixes, delimiters and cursors must be well-formed Unicode strings. Omit the cursor on the first page. Invalid options or an empty cursor return `INVALID_LIST_OPTIONS`. Local skips completed subtrees on later pages. S3 returns `OPERATION_FAILED` for missing keys, keys outside the prefix, oversized pages or contradictory cursors. Prefix deletion stops before processing the invalid page. Earlier deletions remain in effect.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `storage.dir.list(options?)` | Paginate objects under a prefix | Optional `options: ListOptions` selects key ranges and handles paging. See [list fields](#storage-list-options). | [`ListResult`](../data/storage.en.md#listing-page) | `await storage.dir.list({ prefix: 'backup/' })` |
| `storage.dir.delete(prefix)` | Delete objects under a prefix | `prefix: string` is required. Matches the start of an object key. An empty string matches all keys | `void` | `await storage.dir.delete('backup/')` |

On failure, `error.ext.deletePrefix.completedPages` counts fully processed pages. `deletedCount` includes confirmed deletions on the failed page. See `error.ext.deleteMany` for that batch. List remaining objects again before retrying if writes may have occurred.

<a id="storage-list-options"></a>

**ListOptions**

| Field | Type | Required and default | Purpose and when it applies |
| --- | --- | --- | --- |
| `prefix` | `string` | `""` | Select object keys starting with this literal prefix. |
| `delimiter` | `string` | No grouping when omitted | Group at the first delimiter after the prefix into commonPrefixes. An empty delimiter also disables grouping. |
| `maxKeys` | `number` | Default 1000 | Integer 1–1000. Counts objects and common prefixes together. |
| `continuationToken` | `string` | Omit on the first page | Pass the previous nextContinuationToken unchanged. Keep the backend, root, prefix, and delimiter. |

With `reports/summary.txt` and `reports/2026/jan.txt` present, `{ prefix: "reports/", delimiter: "/" }` puts the summary in `files` and `["reports/2026/"]` in `commonPrefixes`.

`storage.dir.delete(prefix)` deletes objects page by page based on the literal start of each key. For example, `reports/draft-` matches `reports/draft-1.txt`, and `reports/` matches keys under that path. An empty prefix clears the objects in the container.

#### Scenario: Browse and clean a prefix

```ts
// Fragment inside an async application function; return failed results to its caller.
// Write one byte under the example prefix. Success returns metadata. Return the failed result on failure.
const putResult = await storage.file.put('demo-prefix/a.txt', 'a')
if (!putResult.success)
  return putResult
putResult.data
// List up to 20 objects under demo-prefix/. The page includes a.txt. Return the failed result on failure.
const pageResult = await storage.dir.list({ prefix: 'demo-prefix/', maxKeys: 20 })
if (!pageResult.success)
  return pageResult
const page = pageResult.data
// page contains metadata for demo-prefix/a.txt and backend pagination information
// Delete objects under the prefix. Success has no data. Return the failed result on partial failure.
const deleteResult = await storage.dir.delete('demo-prefix/')
if (!deleteResult.success)
  return deleteResult
// Recheck the original key after cleanup. The result is false unless recreated. Return the failed result on failure.
const existsResult = await storage.file.exists('demo-prefix/a.txt')
if (!existsResult.success)
  return existsResult
existsResult.data // false when no concurrent writer recreates it
```

The input targets demo-prefix/. Pages include metadata and continuation details. Prefix deletion is not atomic with concurrent uploads, which can recreate objects.

<a id="signed-urls"></a>

### Authorize direct transfers: `storage.presign`

S3 supports short-lived URLs for a specific object and operation. Authorize the user and object before signing.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `storage.presign.getUrl(key, options?)` | Sign a temporary download URL | Required `key: string` is the object key. See [signing options](#storage-presign-options) for optional `options: PresignOptions`. | `string` | `await storage.presign.getUrl('report.txt')` |
| `storage.presign.putUrl(key, options?)` | Sign a temporary upload URL | Required `key: string` is the destination object key. See [signing options](#storage-presign-options) for optional `options: PresignUploadOptions`. | `string` | `await storage.presign.putUrl('report.txt')` |
| `storage.presign.publicUrl(key)` | Resolve a configured public URL | `key: string`, required object key | `string or null` | `storage.presign.publicUrl('report.txt')` |

<a id="storage-presign-options"></a>

**Signing options**

| Field | Type | Required and default | Purpose and when it applies |
| --- | --- | --- | --- |
| `expiresIn` | `number` | Default 3600 seconds | Used for PUT and GET. Accepts integer seconds from 1 to 604800. |
| `responseContentType` | `string` | Optional | GET signing only. Overrides the download response Content-Type. |
| `responseContentDisposition` | `string` | Optional | GET signing only. Can request attachment and a suggested filename. |
| `contentType` | `string` | `application/octet-stream` | PUT signing only. The actual PUT must send the same Content-Type. |

`responseContentType` and `responseContentDisposition` only affect the download response signed by `getUrl`. In the example, `putUrl` signs `text/plain` for upload, so the client sends that value as Content-Type.

#### Scenario: Authorize direct transfers

A signed URL separates authorization from the byte transfer. This requires initialized S3 storage and an application-authorized object key.

![Private files: authorize before direct transfer](../images/function-storage-presign.en.svg)

After receiving the URL, the browser connects to object storage, which verifies the signature and expiry before transferring the file. The PUT signature binds the `Content-Type` header. Send the same value with the upload. If `contentType` was omitted when signing, send `application/octet-stream`. `publicUrl()` encodes each key segment and appends the result to the configured public address.

```ts
// Fragment inside an async application function; return failed results to its caller.
// Requires initialized S3 storage and prior application authorization.
// Sign a 300-second upload URL for the report key and text/plain. Success returns the URL. Return the failed result on failure.
const uploadUrlResult = await storage.presign.putUrl('reports/demo.txt', { expiresIn: 300, contentType: 'text/plain' })
if (!uploadUrlResult.success)
  return uploadUrlResult
const uploadUrl = uploadUrlResult.data
// Sign a 300-second download URL for the same report. Success returns the URL. Return the failed result on failure.
const downloadUrlResult = await storage.presign.getUrl('reports/demo.txt', { expiresIn: 300 })
if (!downloadUrlResult.success)
  return downloadUrlResult
const downloadUrl = downloadUrlResult.data
// Resolve the public URL from the report key and public base configuration. Returns null when unavailable.
const publicUrl = storage.presign.publicUrl('reports/demo.txt') // string or null
```

Inputs use one key and a 300-second lifetime. Hosts and signatures vary. Upload Content-Type must match the signed value. publicUrl only applies public-address rules; it neither checks permission nor makes an object public.

<a id="download-authorization"></a>

#### Scenario: Authorize a download

Check sign-in, object ownership and download permission before issuing a URL. For S3, set a browser-reachable `publicEndpoint`. The HTTP default is 900 seconds and the Node default is 3,600 seconds. Both accept 1–604,800 whole seconds. This browser handler requests five minutes.

```ts
import { apiClient } from '@h-ai/api-client'

export async function download(key: string) {
  const link = await apiClient.storage.presignedUrls.createDownload({ key, expiresIn: 300 })
  if (!link.success)
    return link
  window.location.assign(link.data.url)
  return link
}
```

Keep the signed GET URL intact, including host, prefix and query. A browser link avoids buffering a large Blob. To retry an expired link, request authorization again. The HTTP upload request accepts `key`, `contentType` and `expiresIn`. Verify the actual object after upload. A cancelled browser request does not revoke the URL.

<a id="cancel-upload"></a>

#### Cancelling an upload and reading its result

Pass `abortController` to `storage.client.uploadWithPresignedUrl()` and call its `abort()` method when the user cancels. Supplying `onProgress` selects native XHR; without it, the client uses fetch. Cancellation stops the local request and does not roll back an object already written remotely.

Here, `signed.url` comes from the application's authorization endpoint and `signed.contentType` matches the type used to sign it. `controls` contains the page's existing cancel button, progress bar and status element.

```ts
import { storage } from '@h-ai/storage/client'

export async function uploadFile(
  file: File,
  signed: { url: string, contentType: string },
  controls: { cancel: HTMLButtonElement, progress: HTMLProgressElement, status: HTMLElement },
) {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  controls.cancel.type = 'button'
  controls.cancel.disabled = false
  controls.progress.max = 100
  controls.progress.value = 0
  controls.status.textContent = 'Uploading'
  controls.cancel.addEventListener('click', cancel)

  try {
    const result = await storage.client.uploadWithPresignedUrl(signed.url, file, {
      contentType: signed.contentType,
      abortController: controller,
      onProgress: ({ percent }) => { controls.progress.value = percent },
    })
    if (!result.success) {
      // Cancellation reaches this branch too; error is a localized failure message.
      controls.status.textContent = result.error ?? 'Upload failed'
      return result
    }
    controls.status.textContent = 'Upload complete'
    return result
  }
  finally {
    controls.cancel.removeEventListener('click', cancel)
    controls.cancel.disabled = true
  }
}
```

Cancelling an in-progress upload resolves with `success: false` and a localized cancellation message in `error`; a completed upload returns `success: true`. Network failures also return failure, so check `success` and display `error` rather than treating every failure as cancellation. The button listener is removed in every case. After cancellation, check the business service to determine whether the object was already written.

<a id="checksums"></a>

### Check byte integrity: `storage.checksum`

Node computes digests for large in-memory inputs in a bounded Worker pool. Streams are read in chunks and honor the caller’s cancellation signal.

Checksums do not require storage initialization. Both sides must use the same algorithm and encoding.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `storage.checksum.generate(data, options?)` | Compute a content checksum | Required `data: StorageData` is the content. See [checksum options](#storage-checksum-options) for `options?: ChecksumOptions`. | `string` | `await storage.checksum.generate('Hello')` |
| `storage.checksum.verify(data, expected, options?)` | Verify a content checksum | Required `data: StorageData` and `expected: string` supply the content and expected digest. Match its algorithm and encoding in [checksum options](#storage-checksum-options). | `boolean` | `await storage.checksum.verify('Hello', expected)` |

<a id="storage-checksum-options"></a>

**ChecksumOptions**

| Field | Type | Required and default | Purpose and when it applies |
| --- | --- | --- | --- |
| `algorithm` | `'sha256' \| 'sha384' \| 'sha512' \| 'sha1' \| 'md5'` | `sha256` | Select the digest. SHA-1 and MD5 are for compatibility integrity checks only. |
| `encoding` | `'hex' \| 'base64'` | `hex` | Use the same encoding to generate and verify. Hex output is lowercase. |
| `signal` | `AbortSignal` | Optional | Cancel digest processing or the stream read. |

For the UTF-8 bytes of `abc`, `{ encoding: "base64" }` encodes the SHA-256 digest as `ungWv48Bz+pBQUDeXa4iI7ADYaOWF3qctBD/YfIAFa0=`.

#### Scenario: Check byte integrity

```ts
// Fragment inside an async application function; return failed results to its caller.
// Generate the default SHA-256 digest string for the bytes of hello. Return the failed result on failure.
const digestResult = await storage.checksum.generate('hello')
if (!digestResult.success)
  return digestResult
const digest = digestResult.data
// Check the same bytes against the generated digest. Success returns true. Return the failed result on processing failure.
const verifyResult = await storage.checksum.verify('hello', digest)
if (!verifyResult.success)
  return verifyResult
verifyResult.data // true
// Compare changed bytes to the original digest. Success returns false. Return the failed result on processing failure.
const verifyResult2 = await storage.checksum.verify('changed', digest)
if (!verifyResult2.success)
  return verifyResult2
verifyResult2.data // false
```

The same hello bytes match; changed bytes return false. A digest is not an access credential, and an S3 ETag is not this content checksum.

<a id="browser-files"></a>

### Upload, download and save in browsers: `storage.client`

`storage.client` consumes server-authorized URLs or user-selected files. It requires no `storage.init()` and grants no business permissions. The Node root, Browser conditional entry and `@h-ai/storage/client` all use the same `storage.client.xxx` calls. Browser entries provide no server file, directory, presigning or lifecycle operations.

`ClientOperations` describes the six methods below. Uploads use `ClientUploadOptions`, progress callbacks receive `UploadProgress`, and downloads and saving use `ClientDownloadOptions`. Import these types from `@h-ai/storage/client`.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `storage.client.uploadWithPresignedUrl(url, data, options?)` | Upload bytes | Required `url: string` is the authorized upload URL, and `data` is a File, Blob, ArrayBuffer, or string to send. See [browser transfer options](#storage-browser-transfer-options). | `Promise<{ success: boolean; error?: string }>` | `await storage.client.uploadWithPresignedUrl(url, file, { contentType: file.type })` |
| `storage.client.downloadWithPresignedUrl(url, options?)` | Download a Blob | Required `url: string` is the authorized download URL. See [browser transfer options](#storage-browser-transfer-options) for cancellation. | `Promise<{ success: boolean; data?: Blob; error?: string }>` | `await storage.client.downloadWithPresignedUrl(url)` |
| `storage.client.downloadAndSave(url, options?)` | Download and save | Required `url: string` is the authorized download URL. See [browser transfer options](#storage-browser-transfer-options) for the filename and cancellation. | `Promise<{ success: boolean; error?: string }>` | `await storage.client.downloadAndSave(url, { filename: "report.txt" })` |
| `storage.client.getFileExtension(file)` | Read an extension | Required `file: File`. Reads its `name` | `string` | `storage.client.getFileExtension(file)` |
| `storage.client.getMimeType(extension)` | Resolve a MIME type | `extension: string` File extension such as txt. Unknown values return application/octet-stream | `string` | `storage.client.getMimeType("txt")` |
| `storage.client.formatFileSize(bytes)` | Format a byte count | `bytes: number` Number of bytes to display, such as the file size | `string` | `storage.client.formatFileSize(1024)` |

<a id="storage-browser-transfer-options"></a>

**Browser transfer options**

| Field | Type | Required and default | Purpose and when it applies |
| --- | --- | --- | --- |
| `ClientUploadOptions.contentType` | `string` | Optional | Set PUT Content-Type. If signed, send the same value explicitly. |
| `ClientUploadOptions.onProgress` | `(progress: UploadProgress) => void` | Optional | Uses XMLHttpRequest when supplied. Called only when the total is computable. loaded and total are bytes; percent is a percentage. |
| `ClientUploadOptions.abortController / ClientDownloadOptions.abortController` | `AbortController` | Optional | Cancel this transfer. A pre-aborted controller prevents the request. Upload cancellation does not roll back a stored object. |
| `ClientDownloadOptions.filename` | `string` | Localized download name | Only for downloadAndSave. Supplies the suggested browser filename. |

#### Scenario: Upload a selected file and save a download

Both URLs come from successful signing responses; file comes from the file picker. Invoke this function on user action. Upload/download results use their own success/error shape, rather than HaiResult.

```ts
import { storage } from '@h-ai/storage/client'

async function transfer(file: File, uploadUrl: string, downloadUrl: string) {
  // Read the extension from the caller's filename, or an empty string if absent.
  const extension = storage.client.getFileExtension(file)
  // If file.type is missing, use the extension to resolve the MIME type, falling back to application/octet-stream.
  const contentType = file.type || storage.client.getMimeType(extension)
  // Format the file's byte count. For example, 1024 bytes displays as 1.00 KB.
  const displayedSize = storage.client.formatFileSize(file.size)
  // Upload the original file to the supplied URL with the MIME type. Success signals completion. Read error on failure.
  const uploaded = await storage.client.uploadWithPresignedUrl(uploadUrl, file, { contentType })
  if (!uploaded.success)
    throw new Error(uploaded.error ?? 'Upload failed')
  // Retrieve bytes from the signed download URL. Success data is a Blob. Read error on failure.
  const downloaded = await storage.client.downloadWithPresignedUrl(downloadUrl)
  if (!downloaded.success || !downloaded.data)
    throw new Error(downloaded.error ?? 'Download failed')
  // Use the same URL and original filename to trigger a browser download. Success means it was triggered. Read error on failure.
  const saved = await storage.client.downloadAndSave(downloadUrl, { filename: file.name })
  if (!saved.success)
    throw new Error(saved.error ?? 'Save failed')
  return { extension, displayedSize, blob: downloaded.data }
}
```

<a id="http-contract-extensions"></a>

### Enable optional HTTP contracts

Mount upload and download to transfer files through the application. Each file has a 5 MiB limit. Uploads create new objects, and downloads return an attachment after the host verifies object access. [Endpoints and fields](api-contract.en.md#http-contract-extensions)

<a id="errors"></a>

## Error handling

Check `success` before reading `data`. Match `error.code` against the exported error constant. Common cases follow.

| Constant | Code | Meaning |
| --- | --- | --- |
| `HaiStorageError.NOT_INITIALIZED` | `hai:storage:010` | Initialize the module first |
| `HaiStorageError.CONNECTION_FAILED` | `hai:storage:001` | Connection failed |
| `HaiStorageError.OPERATION_FAILED` | `hai:storage:002` | File operation failed |
| `HaiStorageError.NOT_FOUND` | `hai:storage:003` | Object missing |
| `HaiStorageError.PERMISSION_DENIED` | `hai:storage:005` | Permission denied |
| `HaiStorageError.PRESIGN_FAILED` | `hai:storage:013` | URL signing failed |
| `HaiStorageError.UNSUPPORTED_OPERATION` | `hai:storage:018` | Backend does not implement the operation |
| `HaiStorageError.INVALID_LIST_OPTIONS` | `hai:storage:019` | Invalid listing options |
| `HaiStorageError.CONFIG_ERROR` | `hai:storage:012` | Check the configuration |

#### Scenario: Handle a missing object separately

```ts
import { HaiStorageError, storage } from '@h-ai/storage'

const result = await storage.file.get('image.png')
if (!result.success && result.error.code === HaiStorageError.NOT_INITIALIZED.code) {
}
```
