# @h-ai/vecdb API Reference

[简体中文](vecdb.md) · [English](vecdb.en.md) · [日本語](vecdb.ja.md) · [README](../../../packages/vecdb/README.en.md)

[Quick start](#quick-start) · [API reference](#api-reference) · [Configuration](../configuration/vecdb.en.md) · [Data structures](../data/vecdb.en.md)

[Choose dimensions and metric](#collections) · [Upsert a vector with metadata](#vectors)

<a id="module-dependencies"></a>

## Dependencies

| Dependency | Purpose | When required | Setup order |
| --- | --- | --- | --- |
| `@h-ai/core` | Provide logging and common result handling | Installed with VecDB | Initialize Core first if the app uses its configuration service |
| LanceDB (`@lancedb/lancedb`, `apache-arrow`) | Store and search vectors locally | With `type: "lancedb"` for local development | Ensure the optional driver, Arrow dependency, and a writable directory are available before `vecdb.init()` |
| PostgreSQL (pgvector extension, `pg`) | Connect to shared PostgreSQL for vector search | With `type: "pgvector"` | Prepare the driver, database, and extension, then call `vecdb.init()` directly |
| Qdrant | Access the vector database over HTTP | With `type: "qdrant"` | Prepare the service URL and any credentials before `vecdb.init()` |
| Chroma (`chromadb`) | Connect to a remote Chroma server or start one locally | With `type: "chroma"` | Prepare the driver. Remote connections need a service URL. Local `path` mode needs the command set by `serverCommand` (default: `chroma`). Then call `vecdb.init()` |

## Quick start

### Example

Install the package in a Node project with the optional LanceDB driver enabled. Save the code as `vecdb-demo.mts` and run `node vecdb-demo.mts` from a test directory without `./data/vecdb/docs.lance`. The collection persists on disk. Use another test directory for a fresh run.

```sh
pnpm add @h-ai/vecdb
```

```ts
import process from 'node:process'
import { vecdb } from '@h-ai/vecdb'

// Open LanceDB at ./data/vecdb. Success has no data. Read error on connection failure.
const initialized = await vecdb.init({ type: 'lancedb', path: './data/vecdb' })
if (!initialized.success)
  throw new Error(initialized.error.message)

try {
  // Create docs with three dimensions and cosine scoring. Success has no data. Read error if the name is taken or creation fails.
  const created = await vecdb.collection.create('docs', { dimension: 3, metric: 'cosine' })
  if (!created.success)
    throw new Error(created.error.message)

  // Insert the ID, three-dimensional vector, content, and source into docs. Success has no data. Read error on failure.
  const inserted = await vecdb.vector.insert('docs', [
    {
      id: 'doc-1',
      vector: [1, 0, 0],
      content: '安装说明',
      metadata: { source: 'wiki' }
    },
  ])
  if (!inserted.success)
    throw new Error(inserted.error.message)

  // Search docs with this three-dimensional vector for up to five hits scoring at least 0.7. Success returns a hit array or []. Read error on failure.
  const matches = await vecdb.vector.search('docs', [0.9, 0.1, 0], { topK: 5, minScore: 0.7 })
  if (!matches.success)
    throw new Error(matches.error.message)
  // 命中项包含 id、score、content 和 metadata。
  const firstMatch = matches.data[0]
  if (firstMatch && firstMatch.id !== 'doc-1')
    throw new Error('Expected to find doc-1')
  process.stdout.write(`${JSON.stringify(firstMatch ?? matches.data)}\n`)
}
finally {
  // Close this connection without arguments. Success has no data. A failure is logged by code.
  const closed = await vecdb.close()
  if (!closed.success)
    process.stderr.write(`Vecdb close failed: ${closed.error.code}\n`)
}
```

Look for `id: "doc-1"` and `metadata.source: "wiki"` in the output. Higher scores indicate a closer match. Repeat with `minScore: 1` to see an empty hit array for this query.

<a id="features"></a>

## API Reference

Each section lists individual interfaces, then follows the calls through a task. Parameters and defaults describe the arguments; call examples show the invocation, and returns describe the result or successful data as noted below. Check `success` on `HaiResult` before reading `data`. Detailed parameter defaults and advanced constraints remain linked to the Chinese reference.

Import the module as in the quick start. Except for lifecycle examples, run scenarios after initialization and before closure. Each call checks HaiResult.success before reading data and returns the original failed result to its caller. Scenarios without a function declaration are fragments inside an async application function. Use isolated test data and explicit cleanup.

<a id="connection"></a>

### Connect and close: `vecdb`

Connect to a vector backend before using collections; keep raw connection details within trusted server code.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `vecdb.init(config)` | Initialize the configured backend | Required `config: VecdbConfigInput` selects a backend via `type`. See [configuration](../configuration/vecdb.en.md). | `HaiResult<void>` | `await vecdb.init({ type: 'lancedb', path: './data/vecdb' })` |
| `vecdb.close()` | Wait and release the current connection | None | `HaiResult<void>` | `await vecdb.close()` |
| `vecdb.isInitialized` | Read whether operations can run | Read-only property | `boolean` | `vecdb.isInitialized` |
| `vecdb.config` | Read the current config with credentials removed | Read-only property | `VecdbConfig or null` | `vecdb.config` |
| `vecdb.rawConnection` | Read connection details for trusted server code, possibly including credentials | Read-only property | `VecdbConnection or null` | `vecdb.rawConnection` |

#### Scenario: Connect and close

```ts
// Fragment inside an async application function; return failed results to its caller.
// Open LanceDB at ./data/docs-demo. Success enables collection access and has no data. Return the original failed result on failure.
const initResult = await vecdb.init({ type: 'lancedb', path: './data/docs-demo' })
if (!initResult.success)
  return initResult
// Read readiness directly. After successful connection this is true.
vecdb.isInitialized // true
// Read type from the sanitized configuration after connection. Here it is lancedb.
vecdb.config?.type // 'lancedb'
// Read backend connection details for in-process integration. They can contain credentials.
const connection = vecdb.rawConnection // backend-specific connection; may contain credentials
// Close the connection without arguments. Success has no data. Return the failed result on failure.
const closeResult = await vecdb.close()
if (!closeResult.success)
  return closeResult
// Read the configuration after close. It is null.
vecdb.config // null
```

Use this local backend in development. Reconnect before the next examples. Never log rawConnection or return it to a browser.

Each async operation returns a HaiResult. The table shows successful data; check success before using it.

Scores run from 0 to 1 and are not percentages. Test a threshold with the actual metric and provider. A scan returns only IDs. Pass the returned nextCursor even after an empty page, and keep using the same collection and backend.

<a id="production-backends"></a>

#### Production backend requirements

Use Qdrant, pgvector, or a separately deployed Chroma service in production. With `NODE_ENV=production` or `HAI_CORE_ENV=production`, `init` rejects LanceDB and embedded Chroma. Explicit tests can set `HAI_E2E=1` or `HAI_E2E_MOCK=1` to bypass this check. See [shared state and recovery](../../../.agents/instructions/distributed-state.md) in Chinese.

When a connection already exists, `init` validates the new configuration and deployment environment first. Failed validation returns `CONFIG_ERROR` and the existing connection remains available. After successful validation, the module closes the previous connection before connecting to the new backend.

<a id="connection-recovery"></a>

#### Scenario: Recover from failed connection cleanup

If an idle pgvector connection drops, the pool removes it and creates a new connection as needed. Operations around the outage can still fail. Check `success` on each result.

Calling `vecdb.close()` stops new operations, including requests through operation objects the application has saved. Concurrent calls share the same cleanup. If initialization or close fails with `error.ext.cleanupPending` set to `true`, call `close()` again to retry cleanup. An `init()` call also clears pending resources before connecting.

```ts
// Fragment inside an async application function. Successful close has no data.
const closed = await vecdb.close()
if (!closed.success) {
  if (!closed.error.ext?.cleanupPending)
    return closed
  // Reattempt cleanup of pending resources and return any further failure.
  const retried = await vecdb.close()
  if (!retried.success)
    return retried
}
```

For embedded Chroma, close waits for the service process started directly by the module to exit. The module waits up to 1.5 seconds after signaling termination. It then tries forced termination and waits up to another 1.5 seconds. If it cannot confirm exit, it returns a failure and retains the process handle for another cleanup attempt.

<a id="collections"></a>

### Prepare and remove collections: `vecdb.collection`

A collection fixes the vector dimension and metric. Dropping it removes all its vectors.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `vecdb.collection.create(name, options)` | Create a collection | `name` names the collection and `options.dimension` must be a positive integer. All stored and query vectors must match that dimension. `metric` is `cosine`, `euclidean`, or `dot`. It defaults to the connection setting or `cosine` | `void` | `await vecdb.collection.create('documents', { dimension: 3 })` |
| `vecdb.collection.drop(name)` | Drop the collection and its vectors | `name: string` Required configured collection name | `void` | `await vecdb.collection.drop('documents')` |
| `vecdb.collection.exists(name)` | Check whether the collection exists | `name: string` Required configured collection name | `boolean` | `await vecdb.collection.exists('documents')` |
| `vecdb.collection.info(name)` | Read collection dimension, metric, and document count | `name: string` Required configured collection name | `CollectionInfo` | `await vecdb.collection.info('documents')` |
| `vecdb.collection.list()` | List collection names | None | `string[]` | `await vecdb.collection.list()` |

When instances race to create the same collection in Chroma, pgvector, or Qdrant, a call that finds it already created returns `COLLECTION_ALREADY_EXISTS`. Before using a shared collection created by another instance, check that its dimension and metric match your application. Dropping a missing Qdrant collection returns `COLLECTION_NOT_FOUND`.

For a collection created through native Chroma that has never received a vector, `vecdb.collection.info()` returns a `dimension` of `0`. The first write determines the dimension. Chroma retains it even if all records are later deleted. The metric comes from Chroma’s native index definition. Collection information and vector search return `CONFIG_ERROR` if it is declared only in collection metadata. Supply `options.dimension` when creating a collection through VecDB.

pgvector reads `hai.vecdb.metric=<metric>` from the `vector` column comment. Without a valid comment, `collection.info()` and `vector.search()` return `CONFIG_ERROR`. [pgvector storage layout](../data/vecdb.en.md#pgvector)

#### Scenario: Prepare and remove collections

```ts
// Fragment inside an async application function; return failed results to its caller.
// Create demo-docs with dimension 3 and cosine scoring. Success has no data. Return the failed result on failure.
const createResult = await vecdb.collection.create('demo-docs', { dimension: 3, metric: 'cosine' })
if (!createResult.success)
  return createResult
// Check the newly created demo-docs. Success returns true. Return the failed result on a backend failure.
const existsResult = await vecdb.collection.exists('demo-docs')
if (!existsResult.success)
  return existsResult
existsResult.data // true
// List collection names without arguments. The array contains demo-docs. Return the failed result on failure.
const listResult = await vecdb.collection.list()
if (!listResult.success)
  return listResult
listResult.data // includes 'demo-docs'
// Read metadata for demo-docs. It has dimension 3, cosine scoring, and zero documents. Return the failed result on failure.
const infoResult = await vecdb.collection.info('demo-docs')
if (!infoResult.success)
  return infoResult
const info = infoResult.data // dimension 3, cosine, zero documents
// Drop demo-docs and its data. Success has no data. Return the failed result on failure.
const dropResult = await vecdb.collection.drop('demo-docs')
if (!dropResult.success)
  return dropResult
// Check the dropped demo-docs again. Success returns false. Return the failed result on query failure.
const existsResult2 = await vecdb.collection.exists('demo-docs')
if (!existsResult2.success)
  return existsResult2
existsResult2.data // false
```

Use a new collection name. Recreate the three-dimensional collection before the vector scenario; backend failures remain failed results.

[Detailed parameters and workflows](vecdb.md#collections)

<a id="vectors"></a>

### Write, search and clean documents: `vecdb.vector`

Workers prepare Arrow batches or SQL parameters for large LanceDB and pgvector writes. The host commits writes. Workers decode and validate large Qdrant responses and preserve full uint64 scroll cursors.

Insert and search vectors of the same dimension. Update or delete by ID; scan IDs for inventory and cleanup.

#### Interface list

| API | Purpose | Parameters and defaults | Return value or failure | Call example |
| --- | --- | --- | --- | --- |
| `vecdb.vector.insert(collection, documents)` | Insert document vectors | `collection: string` Required collection name. `documents: VectorDocument[]` Required documents. See [document fields](#vecdb-vector-options) | `void` | `await vecdb.vector.insert('documents', [{ id: 'doc-1', vector: [1, 0, 0] }])` |
| `vecdb.vector.upsert(collection, documents)` | Insert or replace a whole document by ID | `collection: string` Required collection name. `documents: VectorDocument[]` Required documents. See [document fields](#vecdb-vector-options) | `void` | `await vecdb.vector.upsert('documents', [{ id: 'doc-1', vector: [1, 0, 0], content: '新版' }])` |
| `vecdb.vector.delete(collection, ids)` | Delete documents by ID | `collection: string` Required collection name. `ids: string[]` Document IDs to delete | `void` | `await vecdb.vector.delete('documents', ['doc-1'])` |
| `vecdb.vector.search(collection, vector, options?)` | Search by vector similarity | `collection: string` Required collection name. `vector: number[]` Query vector matching the collection dimension. `options?: VectorSearchOptions` See [search fields](#vecdb-vector-options) | `VectorSearchResult[]` | `await vecdb.vector.search('documents', [0.9, 0.1, 0], { topK: 5 })` |
| `vecdb.vector.count(collection)` | Count documents. Qdrant counts all points in the collection | `collection: string` Required collection name | `number` | `await vecdb.vector.count('documents')` |
| `vecdb.vector.scan(collection, options?)` | Page through document IDs | `collection: string` Required collection name. `options?: VectorScanOptions` See [scan fields](#vecdb-vector-options) | `VectorScanPage` | `await vecdb.vector.scan('documents', { limit: 32 })` |

Each Chroma or LanceDB hit needs a finite distance. Zero is valid under the selected metric. A missing or non-finite distance or a mismatch in hit and distance counts fails the query with `QUERY_FAILED`.

<a id="vecdb-vector-options"></a>

**Document, search and scan fields**

| Field | Type | Required and default | Purpose and when it applies |
| --- | --- | --- | --- |
| `VectorDocument.id` | `string` | Required | Stable application document identifier used for replacement and deletion. |
| `VectorDocument.vector` | `number[]` | Required | Floating-point values matching the collection dimension. |
| `VectorDocument.content` | `string` | Optional | Source text to return with a hit. |
| `VectorDocument.metadata` | `Record<string, unknown>` | Optional | Store auxiliary data such as source for later filtering. See [metadata replacement](#chroma-metadata-replacement) for the reserved Chroma key. |
| `VectorSearchOptions.topK` | `number` | `10` | Maximum matches ranked by similarity. |
| `VectorSearchOptions.minScore` | `number` | `0` | Inclusive 0–1 score threshold. |
| `VectorSearchOptions.filter` | `Record<string, unknown>` | No metadata filter | Match each document's `VectorDocument.metadata` in the selected collection, for example `{ tenantId: 'tenant-a' }`. |
| `VectorScanOptions.cursor` | `string` | Omit for the first page | Pass the previous nextCursor for the same backend and collection. |
| `VectorScanOptions.limit` | `number` | `64` | Document IDs per page, integer 1–128. |

`topK` caps the number of results ranked by similarity. `minScore` is an inclusive score threshold from 0 to 1. Write `metadata: { source: 'handbook' }`, then search with `filter: { source: 'handbook' }`. VecDB matches the [corresponding stored fields](../data/vecdb.en.md#document-field-mapping) on each backend.

For portable equality filters, use top-level string fields. When you supply several fields, all must match. Comparisons involving numbers, `null`, nested fields, and operators depend on the backend. LanceDB uses typed equality for strings, finite numbers, booleans, and `null`. A missing field cannot match `null`, and unsupported values yield `CONFIG_ERROR`. LanceDB search requires an Arrow JSON metadata column even without a filter. If the column is missing, search returns `CONFIG_ERROR`.

##### Duplicate document IDs

Suppose `doc-1` already stores the text `Install`, and a second `insert` call sends the same ID with `Install v2`. The second call behaves as follows.

| Backend | Result of the second `insert` |
| --- | --- |
| LanceDB | Succeeds and keeps `Install`. Duplicate IDs within one batch fail with `CONFIG_ERROR` for the entire batch. |
| pgvector | Returns `INSERT_FAILED`. The entire batch is rejected and `doc-1` still contains `Install`. |
| Qdrant | Succeeds and replaces the text with `Install v2`. |
| Chroma | Succeeds and keeps `Install`. |

Use `upsert` to update existing documents. See the [Chroma `add` contract](https://docs.trychroma.com/docs/collections/add-data#behaviors) for its behavior on existing IDs.

To build a LanceDB collection from existing documents, see [how to import them](../data/vecdb.en.md#lancedb-import-documents).

##### Chroma metadata replacement

The example below inserts `doc-1` with `{ status: 'draft' }`. Filtering by `status` finds the document. After an `upsert` with the same ID and `{ source: 'handbook' }`, search returns only `source`, and filtering by `{ status: 'draft' }` no longer matches. Direct Chroma reads may still show the omitted field. VecDB submits the active-key list, vector, and text together in both `insert` and `upsert`. Applications that supply the reserved `_hai_vecdb_metadata_keys` field receive an error.

A Chroma record without a valid list can still match an unfiltered vector search. The result includes the ID, score, and available text, with application metadata omitted. Any nonempty application metadata filter excludes such records. [Chroma connection settings](../configuration/vecdb.en.md#chroma-server)

<a id="qdrant-document-visibility"></a>

##### Qdrant documents and server points

Both `search` and `scan` return only points that map back to a VecDB document ID. Other points stay in the collection and do not fill `topK` slots. For example, a collection contains one VecDB document and one native point that cannot be mapped. Even if the native point is closer to the query, `topK: 1` can return the eligible VecDB document. The exact `vector.count()` includes all points and returns `2` in this example. Search returns `QUERY_FAILED` if it reaches the candidate limit before it can confirm the required results.

#### Scenario: Write, search and clean documents

VecDB stores and compares numeric vectors; it does not embed text. Writes and queries must use the same model and dimension.

![From text to search: who creates vectors](../images/function-vecdb-responsibilities.en.svg)

The example uses dimension 3, so both write and query use [1,0,0]; identical cosine vectors score about 1. An application or AI embedding model supplies real vectors. Search returns matches and scores, not generated answers or percentages.

```ts
// Fragment inside an async application function; return failed results to its caller.
// Create demo-docs with dimension 3 and cosine scoring. Success has no data. Return the failed result on failure.
const createResult = await vecdb.collection.create('demo-docs', { dimension: 3, metric: 'cosine' })
if (!createResult.success)
  return createResult
// Insert doc-1, its three-dimensional vector, the text Install, and a draft tag into demo-docs. Success has no data. Return the failed result on failure.
const insertResult = await vecdb.vector.insert('demo-docs', [{ id: 'doc-1', vector: [1, 0, 0], content: 'Install', metadata: { status: 'draft' } }])
if (!insertResult.success)
  return insertResult
// Search by draft status to verify the insert. Success includes doc-1. Return the failed result on failure.
const draftMatches = await vecdb.vector.search('demo-docs', [1, 0, 0], { filter: { status: 'draft' } })
if (!draftMatches.success)
  return draftMatches
draftMatches.data.map(item => item.id) // ['doc-1']
// Count documents in demo-docs after insertion. Success returns 1. Return the failed result on failure.
const countResult = await vecdb.vector.count('demo-docs')
if (!countResult.success)
  return countResult
countResult.data // 1
// Replace doc-1 content and metadata, setting source to handbook. Success has no data. Return the failed result on failure.
const upsertResult = await vecdb.vector.upsert('demo-docs', [{ id: 'doc-1', vector: [1, 0, 0], content: 'Install v2', metadata: { source: 'handbook' } }])
if (!upsertResult.success)
  return upsertResult
// Query the same vector for at most one hit with source=handbook and a score of at least 0.9. Success returns the updated doc-1. Return the failed result on failure.
const matchesResult = await vecdb.vector.search('demo-docs', [1, 0, 0], { topK: 1, minScore: 0.9, filter: { source: 'handbook' } })
if (!matchesResult.success)
  return matchesResult
const matches = matchesResult.data
// The first result is doc-1 with text Install v2, metadata { source: 'handbook' }, and a score of about 1.
// Filter by the removed status=draft. Success returns []. Return the failed result on failure.
const excluded = await vecdb.vector.search('demo-docs', [1, 0, 0], { filter: { status: 'draft' } })
if (!excluded.success)
  return excluded
excluded.data // []
// Read the first page of up to 32 document IDs from demo-docs. Success contains items and an optional nextCursor. Return the failed result on failure.
const pageResult = await vecdb.vector.scan('demo-docs', { limit: 32 })
if (!pageResult.success)
  return pageResult
const page = pageResult.data
// page.items: [{ id: 'doc-1' }]; continue using nextCursor when present
// Delete the listed doc-1 from demo-docs. Success has no data. Return the failed result on failure.
const deleteResult = await vecdb.vector.delete('demo-docs', ['doc-1'])
if (!deleteResult.success)
  return deleteResult
// Count demo-docs after deletion. Success returns 0. Return the failed result on failure.
const countResult2 = await vecdb.vector.count('demo-docs')
if (!countResult2.success)
  return countResult2
countResult2.data // 0
```

The query equals the stored vector, so its normalized cosine score is about 1. Content comes from the latest full upsert. Concurrent changes affect scans; a score is not a percentage.

<a id="tenant-filter"></a>

#### Scenario: Search documents for an authorized tenant

When writing documents to a shared collection, the server stores each document's tenant in `metadata.tenantId`. For a search request, use IAM to authenticate the caller and authorize collection access first. Obtain `authorizedTenantId` from the verified session or the authorization result. The application generates `queryVector` with the same embedding model used for the documents.

```ts
// Fragment inside an async server function. The caller is authorized to search the shared documents collection.
const result = await vecdb.vector.search('documents', queryVector, {
  topK: 5,
  filter: { tenantId: authorizedTenantId },
})
if (!result.success)
  return result
const matches = result.data
```

If the collection contains documents for `tenant-a` and `tenant-b`, a request authorized for `tenant-a` retrieves up to five documents belonging to `tenant-a`. Use `metadata.ownerId` in the same way for owner-scoped searches. Preserve the original error if the search fails. Authorize writes, deletes, and scans separately on the server.

<a id="scan-pages"></a>

#### Scenario: Continue an inventory with a backend cursor

Use `scan` to check document IDs a page at a time. Each item has only an `id`. Continue whenever the result includes `nextCursor`, even if the current page is empty, and pass it back to the same backend and collection. Writes or deletes during the scan can change the results. For inventory or cleanup, scan again once the data is stable. See [Qdrant points](#qdrant-document-visibility) for the scan scope on that backend.

```ts
// Fragment inside an async application function. The documents collection already exists.
const firstPage = await vecdb.vector.scan('documents', { limit: 32 })
if (!firstPage.success)
  return firstPage
// On success, data.items contains up to 32 IDs. Continue only if there is a cursor.
const cursor = firstPage.data.nextCursor
if (cursor !== undefined) {
  const nextPage = await vecdb.vector.scan('documents', { cursor, limit: 32 })
  if (!nextPage.success)
    return nextPage
  // data.items contains the next page of IDs. A missing data.nextCursor means the scan is complete.
}
```

<a id="vecdb-errors"></a>

## Error handling

Check `success` on each `HaiResult<T>` before reading `data` or `error`. Preserve the error code and any trace ID in failure logs.

```ts
import { HaiVecdbError, vecdb } from '@h-ai/vecdb'

// Try to create the 1536-dimensional docs collection. Success has no data.
const result = await vecdb.collection.create('docs', { dimension: 1536 })
if (!result.success) {
  switch (result.error.code) {
    case HaiVecdbError.NOT_INITIALIZED.code:
      // Complete vecdb.init() first.
      break
    case HaiVecdbError.COLLECTION_ALREADY_EXISTS.code:
      // Check the existing dimension and metric before reusing the collection.
      break
    case HaiVecdbError.QUERY_FAILED.code:
      // Review the operation error and backend state.
      break
  }
}
```
