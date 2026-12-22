# @h-ai/vecdb Configuration

[简体中文](vecdb.md) · [English](vecdb.en.md) · [日本語](vecdb.ja.md) · [README](../../../packages/vecdb/README.en.md)

[Quick start](../function/vecdb.en.md#quick-start) · [API reference](../function/vecdb.en.md#api-reference) · [Data structures](../data/vecdb.en.md) · [Settings and owners](#configuration-fields)

## Configuration entry

Load `config/_vecdb.yml` and initialize the chosen backend. Choose a metric before creating collections. Existing collections retain their own metric.

<a id="configuration-fields"></a>

## Configuration reference

Write fields at the top level of `config/_vecdb.yml`. For Qdrant, for example, use `url`. Restart and check the type and destination in `vecdb.config` without logging credentials.

| Field | Type and backend | Requirement or default | Purpose |
| --- | --- | --- | --- |
| `type` | `lancedb`, `pgvector`, `qdrant`, `chroma` | Required | Select one backend. |
| `metric` | `cosine`, `euclidean`, `dot` | `cosine` | Default for new collections. An explicit collection metric takes priority. Existing collections keep theirs. |
| `path` | LanceDB, nonempty string | Required | Local directory. Identical paths on separate machines hold independent data. |
| `url` | pgvector, string | Optional | A nonempty connection string takes precedence over separate connection fields. |
| `database` | pgvector, nonempty string | Required even with `url` | The schema requires a database name. Keep it consistent with the URL. |
| `host` | pgvector, string | `localhost` | Host when using separate fields. |
| `port` | pgvector, integer 1–65535 | `5432` | PostgreSQL port. |
| `user` | pgvector, string | Optional | Database username. |
| `password` | pgvector, string | Optional | Database password from the private server environment. |
| `indexType` | pgvector, `hnsw` or `ivfflat` | `hnsw` | Index for new collections. |
| `tablePrefix` | pgvector, string | `vec_` | Prepend to the collection name to obtain the table name. |
| `url` | Qdrant, URL | `http://localhost:6333` | HTTP(S) endpoint. |
| `apiKey` | Qdrant, string | Optional | Service credential. |
| `url` | Chroma, HTTP(S) origin | Optional | Takes precedence over `path` and host/port. Omit credentials, path prefixes, query and fragment. |
| `path` | Chroma, string | Optional | Supply a directory without `url` to start a local service with persistent storage. |
| `host` | Chroma, string | `localhost` | Host without a URL. |
| `port` | Chroma, integer 1–65535 | `8000` | Port without a URL. |
| `apiKey` | Chroma, printable ASCII excluding spaces | Optional | Bearer token. An empty string sends none. |
| `serverCommand` | Chroma, string | `chroma` | Executable for a local service. |
| `startupTimeout` | Chroma, positive integer in ms | `30000` | Time to wait for local startup. |

### Operation logging

These settings apply to every backend. Enabled operation summaries use `debug` and are filtered by the [Core logging threshold](core.en.md#application-logging).

| Field | Type | Requirement or default | Meaning |
| --- | --- | --- | --- |
| `operationLog` | Object | Optional | Omit it to disable normal-operation summaries. |
| `operationLog.read` | Boolean | `false` | Summarize reads such as collection queries and vector search. |
| `operationLog.write` | Boolean | `false` | Summarize collection changes, vector writes, and deletions. |
| `operationLog.maxLength` | Nonnegative integer | `1000` | Maximum characters in a safe summary. Use `0` to omit the summary. |

## Configuration examples

```yaml schema=@h-ai/vecdb:VecdbConfigSchema
type: lancedb
path: ./data/vectors
```

### Share Qdrant across API instances

Put this in `config/_vecdb.yml`. Instances must connect to the same service to query the same vectors. Supply the API key through the private server environment. Collection names, dimensions and metrics still belong to collection creation.

```yaml schema=@h-ai/vecdb:VecdbConfigSchema
type: qdrant
url: https://vectors.example.com
apiKey: ${HAI_VECDB_APIKEY}
```

### Use PostgreSQL with pgvector

Have the database administrator install pgvector first, then connect to the `knowledge` database. This example selects HNSW. Changing this setting does not rebuild indexes of existing collections.

```yaml schema=@h-ai/vecdb:VecdbConfigSchema
type: pgvector
host: postgres.internal
port: 5432
database: knowledge
user: knowledge_app
password: ${HAI_VECDB_PASSWORD}
indexType: hnsw
```

<a id="pgvector-schema"></a>

#### Select the PostgreSQL schema for collections

pgvector creates collection tables in the current PostgreSQL schema. Reads, writes, and deletion resolve names in `search_path` order. Listing shows tables visible on that path that the current role has permission to access. Use the same `search_path` on instances that share collections. Verify the order with `SHOW search_path` as the application role, then check `vecdb.collection.list()` for the expected collections. See the [PostgreSQL schema search path](https://www.postgresql.org/docs/17/ddl-schemas.html#DDL-SCHEMAS-PATH).

`tablePrefix` is a literal table-name prefix. Underscores and percent signs are ordinary characters. The combined table name is measured in bytes using the database encoding. A name longer than the server setting `max_identifier_length` (usually 63 bytes) returns `CONFIG_ERROR`. See [PostgreSQL identifiers](https://www.postgresql.org/docs/17/sql-syntax-lexical.html#SQL-SYNTAX-IDENTIFIERS).

Use `vecdb.collection.info()` to verify the metric on an existing collection. pgvector reads the `hai.vecdb.metric=<metric>` comment on the `vector` column. Without a valid comment, collection information and vector search return `CONFIG_ERROR`.

<a id="chroma-server"></a>

### Connect to a Chroma server

This connects to a separately deployed Chroma service. Both `insert` and `upsert` store the active metadata keys with the document. Collection information and search use the metric in Chroma’s native index definition. If the metric is declared only in collection metadata, both operations return `CONFIG_ERROR`. The server needs array-valued metadata and both `$contains` and `$not_contains` filters. This behavior was verified with Chroma 1.5.5. After connecting, follow the [metadata replacement example](../function/vecdb.en.md#chroma-metadata-replacement) to write, update, and search for a test document. Confirm that filtering on a removed key with its old value yields no match.

```yaml schema=@h-ai/vecdb:VecdbConfigSchema
type: chroma
url: http://chroma.internal:8000
```
