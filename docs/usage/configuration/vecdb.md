# @h-ai/vecdb 配置

[简体中文](vecdb.md) · [English](vecdb.en.md) · [日本語](vecdb.ja.md) · [README](../../../packages/vecdb/README.md)

[最小接入](../function/vecdb.md#quick-start) · [接口参考](../function/vecdb.md#api-reference) · [数据结构](../data/vecdb.md) · [配置项与归属](#configuration-fields)

<a id="vecdb-配置"></a>

<a id="configuration-entry"></a>

## 配置入口

生成的项目把向量数据库连接设置放在 `config/_vecdb.yml`。应用启动时从 `core.config.get('vecdb')` 读取并传给 `vecdb.init()`。用环境变量覆盖时使用 `HAI_VECDB_` 前缀。见[配置来源和覆盖顺序](runtime.md#配置从哪里来)。

`type` 选择 LanceDB、pgvector、Qdrant 或 Chroma。连接成功后，再用 `vecdb.collection.create()` 设置集合名、每条向量的数字个数和计算相似度的方法。共用数据库的多个应用应为各自的数据使用不同的集合名。

<a id="configuration-fields"></a>

## 配置清单

把下列字段直接写在 `config/_vecdb.yml` 顶层。`type` 决定哪些字段有效。例如 Qdrant 的连接地址写作 `url`。重启后核对 `vecdb.config` 中的类型和目标地址，避免输出凭据。

| 配置项 | 类型与适用条件 | 必填或默认值 | 用途 |
| --- | --- | --- | --- |
| `type` | `lancedb`、`pgvector`、`qdrant`、`chroma` | 必填 | 选择一个后端。 |
| `metric` | `cosine`、`euclidean`、`dot` | `cosine` | 新建集合时的默认距离度量，显式集合参数优先。不会修改已有集合。 |
| `path` | LanceDB，非空字符串 | 必填 | 本地持久化目录。不同机器上同名目录的数据彼此独立。 |
| `url` | pgvector，字符串 | 可省略 | 非空时使用 PostgreSQL 连接串，忽略分开填写的连接参数。 |
| `database` | pgvector，非空字符串 | 即使有 `url` 也必填 | 通过配置校验所需的数据库名，使用 URL 时请保持两者一致。 |
| `host` | pgvector，字符串 | `localhost` | 分开配置时的主机。 |
| `port` | pgvector，整数 1–65535 | `5432` | PostgreSQL 端口。 |
| `user` | pgvector，字符串 | 可省略 | 数据库用户。 |
| `password` | pgvector，字符串 | 可省略 | 数据库密码，由服务端私有环境提供。 |
| `indexType` | pgvector，`hnsw` 或 `ivfflat` | `hnsw` | 新建集合使用的向量索引。 |
| `tablePrefix` | pgvector，字符串 | `vec_` | 拼在集合名前的表名前缀。 |
| `url` | Qdrant，URL | `http://localhost:6333` | 服务 HTTP(S) 地址。 |
| `apiKey` | Qdrant，字符串 | 可省略 | 服务凭据。 |
| `url` | Chroma，HTTP(S) 根地址 | 可省略 | 优先于 `path` 和主机端口。不能有凭据、路径前缀、查询或片段。 |
| `path` | Chroma，字符串 | 可省略 | 提供路径且没有 `url` 时启动本地服务，用此目录保存数据。 |
| `host` | Chroma，字符串 | `localhost` | 省略 URL 时的主机。 |
| `port` | Chroma，整数 1–65535 | `8000` | 省略 URL 时的端口。 |
| `apiKey` | Chroma，可打印 ASCII 字符串，不含空格 | 可省略 | Bearer 凭据，空串表示不发送。 |
| `serverCommand` | Chroma，字符串 | `chroma` | 启动本地 Chroma 的可执行命令。 |
| `startupTimeout` | Chroma，正整数，毫秒 | `30000` | 等待本地服务就绪的上限。 |

<a id="operation-logging"></a>

### 操作日志

各后端共用以下配置。启用的操作摘要以 `debug` 输出，由 [Core 日志阈值](core.md#应用日志) 过滤。

| 配置项 | 类型 | 必填或默认值 | 用途 |
| --- | --- | --- | --- |
| `operationLog` | 对象 | 可省略 | 省略时关闭正常操作摘要。 |
| `operationLog.read` | 布尔值 | `false` | 记录集合查询和向量搜索等读取操作。 |
| `operationLog.write` | 布尔值 | `false` | 记录集合变更和向量写入、删除等操作。 |
| `operationLog.maxLength` | 非负整数 | `1000` | 安全摘要的字符上限。`0` 省略摘要。 |

<a id="configuration-examples"></a>

## 配置示例

```yaml schema=@h-ai/vecdb:VecdbConfigSchema
type: lancedb
path: ./data/vectors
```

### 多个 API 实例共用 Qdrant

写入 `config/_vecdb.yml`。所有实例连接同一个服务，才能查询同一批向量。API Key 由服务端私有环境提供。集合名、向量维度和距离算法仍在创建集合时指定。

```yaml schema=@h-ai/vecdb:VecdbConfigSchema
type: qdrant
url: https://vectors.example.com
apiKey: ${HAI_VECDB_APIKEY}
```

### 使用已安装 pgvector 的 PostgreSQL

先由数据库管理员安装 pgvector 扩展，再让服务连接 `knowledge` 数据库。本例使用 HNSW 索引；更改此处不会自动重建已有集合的索引。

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

#### 选择集合所在的 PostgreSQL schema

pgvector 在 PostgreSQL 的当前 schema 中创建集合表。查询、写入和删除按 `search_path` 查找同名表，列表只显示按该路径可见且当前角色有权限的表。为共享集合的实例设置相同的 `search_path`，以应用角色执行 `SHOW search_path` 核对顺序，再用 `vecdb.collection.list()` 核对已有集合。参见 [PostgreSQL 的 schema 搜索路径](https://www.postgresql.org/docs/17/ddl-schemas.html#DDL-SCHEMAS-PATH)。

`tablePrefix` 是字面表名前缀。下划线和百分号按普通字符处理。拼接后的表名按数据库编码计算字节数，超过服务器的 `max_identifier_length`（通常为 63 字节）时返回 `CONFIG_ERROR`。参见 [PostgreSQL 标识符](https://www.postgresql.org/docs/17/sql-syntax-lexical.html#SQL-SYNTAX-IDENTIFIERS)。

用 `vecdb.collection.info()` 确认已有集合的度量。pgvector 从 `vector` 列的 `hai.vecdb.metric=<metric>` 注释读取度量。缺少有效注释时，集合信息与向量搜索返回 `CONFIG_ERROR`。

<a id="chroma-server"></a>

### 连接独立的 Chroma 服务

此例连接独立运行的 Chroma 服务。`insert` 和 `upsert` 都在写入文档时保存有效元数据键清单。集合信息和搜索使用 Chroma 原生索引定义中的度量。仅在集合元数据中声明度量时，两者返回 `CONFIG_ERROR`。服务需支持数组元数据，以及 `$contains` 和 `$not_contains` 过滤。已用 Chroma 1.5.5 验证。连接后，按[元数据替换示例](../function/vecdb.md#chroma-metadata-replacement)写入、更新并检索一条测试文档，确认移除的键无法用旧值命中。

```yaml schema=@h-ai/vecdb:VecdbConfigSchema
type: chroma
url: http://chroma.internal:8000
```

### 生效与核对

向量后端只保存调用方提供的向量。切换嵌入模型或集合参数时，先核对维度和历史索引兼容性，再以一条已知文档验证写入和检索。[向量存储](ai.md#向量存储)
