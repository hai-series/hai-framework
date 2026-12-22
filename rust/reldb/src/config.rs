/// SQLite 文件设置。原生调用为同步操作。
#[derive(Debug, Clone)]
#[allow(non_snake_case)]
pub struct SqliteConfig {
    /// 文件名或 :memory:。
    pub database: String,
    /// 只读打开，不创建文件。
    pub readonly: bool,
    /// 默认启用 WAL。内存库不支持持久 WAL。
    pub walMode: bool,
}

impl SqliteConfig {
    /// 使用与 Node 相同的读写及 WAL 默认值。
    pub fn new(database: impl Into<String>) -> Self {
        Self {
            database: database.into(),
            readonly: false,
            walMode: true,
        }
    }
}
