# @h-ai/crypto 配置

[简体中文](crypto.md) · [English](crypto.en.md) · [日本語](crypto.ja.md) · [README](../../../packages/crypto/README.md)

[最小接入](../function/crypto.md#quick-start) · [接口参考](../function/crypto.md#api-reference) · [数据结构](../data/crypto.md) · [配置项与归属](#configuration-fields)

<a id="crypto-配置文件"></a>

<a id="configuration-entry"></a>

## 配置入口

应用直接调用 `crypto.init()`。桌面示例的 `config/_crypto.yml` 由 Vite 读取，只把 `transport` 的公开设置传给客户端。开发时可通过 `HAI_CRYPTO_TRANSPORT_KEYEXCHANGEPATH` 设置与服务端一致的路径。构建时该入口跳过模式文件，修改后重新构建。

算法选项、传输管理器参数和缓存 registry 的 TTL/分钟配额均由代码调用传入，见[调用参数](../function/crypto.md#call-options)。

HTTP 服务的文件配置分别在 `config/_serv.yml` 和 `config/_kit.yml`，字段及生效方式见 [Serv 配置](serv.md)和 [Kit 配置](kit.md)。缓存后端的文件配置见 [Cache](cache.md)；生产私钥由可信启动代码提供，不能写进公开配置。

<a id="configuration-fields"></a>

## 宿主提供的传输密钥环

启用传输加密的 Fullstack 服务在启动时将环境变量 `HAI_CRYPTO_TRANSPORT_SERVERKEYRING` 传给 `crypto.transport.parseServerKeyRing`。该函数接收 JSON 字符串或等价对象。下列字段都必填，没有自动生成的默认值。

| 字段 | 类型与限制 | 用途 |
| --- | --- | --- |
| `activeKeyId` | 1–64 个英文字母、数字、下划线或连字符 | 新握手使用的版本，必须存在于 `keys` |
| `keys` | 版本号到密钥对的映射，版本号格式同上 | 轮换期间可保留旧版本，供仍有效的会话使用 |
| `keys.<版本>.publicKey` | 非空字符串，最多 4096 个 UTF-8 字节 | 该版本公钥 |
| `keys.<版本>.privateKey` | 非空字符串，长度不超过 4096 | 配对私钥，仅在服务端读取 |

校验分两步。`parseServerKeyRing` 检查结构，失败时返回 `INVALID_KEY`。之后 [`createServer`](../function/crypto.md#transport) 再验证每对密钥是否匹配。更新密钥环后重启服务，检查新握手和登录。不要在诊断输出中打印密钥环。

开发和测试的示例应用从 `.env.dev`、`.env.test` 读取 `HAI_CRYPTO_TRANSPORT_SERVERKEYRING`。这两个文件中的密钥仅供示例使用，可以随工程提交，克隆后不需要测试脚本补密钥。生产使用独立私有密钥，保存在 `.env.prod.local` 或 Secret Manager，不能使用公开示例值。所有环境都正常解析并校验密钥环；缺失、无效或不配对会阻止启动。
