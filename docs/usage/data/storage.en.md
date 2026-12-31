# @h-ai/storage Data Structures

[简体中文](storage.md) · [English](storage.en.md) · [日本語](storage.ja.md) · [README](../../../packages/storage/README.en.md)

[Quick start](../function/storage.en.md#quick-start) · [API reference](../function/storage.en.md#api-reference) · [Configuration](../configuration/storage.en.md)

After uploading an invoice, the application uses the object key to fetch the file and inspect size, content type, or business metadata. The selected backend owns the bytes and their lifecycle.

## Object storage

Objects live on the backend under caller-supplied keys. Storage creates no SQL tables or Redis keys.

| Field | Type | Meaning |
| --- | --- | --- |
| `key` | `string` | Application key, at most 1024 UTF-8 bytes. S3 removes the configured prefix from returned keys. |
| `size` | `number` | File size in bytes. |
| `contentType` | `string` | MIME type, optionally set on upload. |
| `lastModified` | `Date` | Modification time. An S3 upload receipt records when the application received the success response. |
| `etag` | Optional `string` | Cache validator based on size and modification time locally or supplied by S3. Use `storage.checksum` for content verification. |
| `metadata` | Optional `Record<string, string>` | Custom attributes supplied on upload. |

With S3, file contents, MIME type and custom attributes are stored in the configured bucket. Bucket settings control retention and old versions. S3 can generate access links with a specified lifetime. The local file and metadata paths are shown below; internal metadata and temporary upload files are not listed as application objects.

<a id="example-data"></a>

### Information about a file

After `storage.file.head("reports/order-42.txt")` succeeds, its `data` contains `FileMetadata`. Here are selected fields.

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

This file is five bytes long. `lastModified` is a `Date` in code and a UTC string in JSON.

<a id="listing-page"></a>

### One page of directory entries

Call [`storage.dir.list`](../function/storage.en.md#directories) with `{ prefix: 'reports/', delimiter: '/', maxKeys: 2 }`. If the directory contains just this file and one nonempty subdirectory, local storage returns this `ListResult`.

| Field | Type | How to read it |
| --- | --- | --- |
| `files` | `FileMetadata[]` | Local storage infers MIME type from the extension and omits `etag`. S3 reports `application/octet-stream` and may include `etag`. Both omit custom `metadata`. Call `head` for upload attributes. |
| `commonPrefixes` | `string[]` | Subpaths grouped by delimiter. Files and subpaths count together toward `maxKeys` (1–1000, default 1000). |
| `isTruncated` | `boolean` | `true` indicates another page. |
| `nextContinuationToken` | Optional `string` | Pass this as `continuationToken` for the next page using the same backend, prefix and delimiter. |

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

### An opened object

A server-side `StorageFileRead` contains the result of a single read. For `reports/order-42.txt`, its `metadata` describes the five-byte text file above, and its `stream` yields that object's bytes. The application can use the metadata to validate the type or set response headers. Call `close()` when finished or when skipping the body to free the file handle or connection.

### A JSON file storing the file type and business attributes

Location: `.hai-storage-meta/<hash>.meta.json` inside the object's directory.

With the local root `./data/storage` and object key `reports/order-42.txt`, Storage writes the contents to `data/storage/reports/order-42.txt`. It writes the uploaded MIME type and custom attributes to `data/storage/reports/.hai-storage-meta/<hash>.meta.json`. `file.head()` and `file.getStreamWithMetadata()` read this metadata file to return those attributes. For example:

```json
{
  "contentType": "text/plain",
  "metadata": {
    "orderId": "order-42"
  }
}
```

This metadata file records `text/plain` and the custom attribute `orderId: order-42`, without file contents, size or modification time. When neither attribute is supplied on upload, the metadata JSON contains `{}`; the uploaded file's contents are unaffected. The filename is a 64-character hexadecimal SHA-256 digest. Windows uses the volume ID, file ID, modification time and size. NTFS can reuse a previous creation time when a deleted name is reused, so Windows excludes it from the digest. Other platforms still use the device ID, inode, creation time, modification time and size. Do not rename or edit the metadata files manually.

A local Storage instance can receive several upload streams in parallel. Writes, copies and deletes to the same destination commit one at a time as they become ready. Each operation identifies the current file just before committing and then removes only the metadata for the version it replaced or deleted. For example, if two uploads and their cleanup succeed, only the last committed file and its metadata remain. Separate processes do not share this queue.

If metadata cleanup fails after the content was written or deleted, the operation still succeeds and logs a warning. Old metadata files may remain. Storage does not scan for earlier leftovers or remove the `.hai-storage-meta/` directory. Keep the current metadata file. Reading the file attributes fails if it is missing or invalid.

When restoring a filesystem snapshot, retain both the contents and `.hai-storage-meta/`, preserving the values used to identify files on the current platform. A regular copy may change them even when the metadata directory is copied too, so `file.head()` may fail to find the matching file. To migrate between filesystems, pause source writes, read the type and custom attributes with `file.head()`, and read the contents with `file.getStream()`. Use `file.put()` on the destination to write the object and create a new metadata file.

On Windows, a local read briefly creates a hard link named `<random-id>.upload.tmp` in the same directory, opens it and immediately removes the link. The link is another name for the same file; it does not copy the contents. An opened stream keeps reading the original file while another request can replace the original key. The filesystem must support hard links, and the service account needs permission to create and delete temporary files in the object directory. Temporary links are excluded from object listings.

<a id="windows-metadata"></a>

### Upgrading local objects on Windows to 1.0.0-rc.4

When upgrading to 1.0.0-rc.4 with existing local objects on Windows, pause writes and back up the entire directory. Use the old version to export each key, body, `contentType` and `metadata`. Use `storage.file.put` with the new version to upload them to a fresh directory. Verify attributes and content with `head` and `get` before switching directories. To roll back, restore the old version and directory and reconcile later writes. S3 and local directories on other platforms are unaffected.
