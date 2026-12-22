use hai_core::HaiError;

/// 与 Node 的 HaiReldbError 保持相同编号和 HTTP 状态。
pub struct HaiReldbError;

impl HaiReldbError {
    /// 违反约束。
    pub const CONSTRAINT_VIOLATION: HaiError = HaiError::new(
        "hai:reldb:003",
        409,
        "违反约束",
        "Constraint violation",
        "制約違反",
    );
    /// 驱动报告死锁。
    pub const DEADLOCK: HaiError =
        HaiError::new("hai:reldb:008", 500, "事务死锁", "Deadlock", "デッドロック");
    /// 数据库超时。
    pub const TIMEOUT: HaiError = HaiError::new(
        "hai:reldb:009",
        504,
        "查询超时",
        "Query timeout",
        "クエリがタイムアウトしました",
    );
    /// 连接、关闭或配置 WAL 失败。
    pub const CONNECTION_FAILED: HaiError = HaiError::new(
        "hai:reldb:001",
        500,
        "数据库连接失败",
        "Database connection failed",
        "データベース接続に失敗しました",
    );
    /// 语句、参数或结果类型错误。
    pub const QUERY_FAILED: HaiError = HaiError::new(
        "hai:reldb:002",
        500,
        "查询失败",
        "Query failed",
        "クエリに失敗しました",
    );
    /// 事务控制失败，或回调错误地使用全局连接。
    pub const TRANSACTION_FAILED: HaiError = HaiError::new(
        "hai:reldb:004",
        500,
        "事务失败",
        "Transaction failed",
        "トランザクションに失敗しました",
    );
    /// 主键或唯一键冲突。
    pub const DUPLICATE_ENTRY: HaiError = HaiError::new(
        "hai:reldb:007",
        409,
        "记录已存在",
        "Duplicate entry",
        "レコードが重複しています",
    );
    /// 连接尚未初始化或已关闭。
    pub const NOT_INITIALIZED: HaiError = HaiError::new(
        "hai:reldb:010",
        500,
        "数据库未初始化",
        "Database not initialized",
        "データベースが初期化されていません",
    );
    /// 配置或标识符错误。
    pub const CONFIG_ERROR: HaiError = HaiError::new(
        "hai:reldb:013",
        500,
        "数据库配置或标识符无效",
        "Invalid database configuration or identifier",
        "データベース設定または識別子が無効です",
    );
    /// 记录不存在。
    pub const RECORD_NOT_FOUND: HaiError = HaiError::new(
        "hai:reldb:006",
        404,
        "记录不存在",
        "Record not found",
        "レコードが見つかりません",
    );
    /// 连接池已耗尽。
    pub const POOL_EXHAUSTED: HaiError = HaiError::new(
        "hai:reldb:011",
        503,
        "连接池已耗尽",
        "Connection pool exhausted",
        "接続プールが枯渇しました",
    );
    /// 不支持的后端类型。
    pub const UNSUPPORTED_TYPE: HaiError = HaiError::new(
        "hai:reldb:012",
        400,
        "不支持的后端类型",
        "Unsupported backend type",
        "サポート対象外のバックエンドです",
    );
    /// 结构变更失败。
    pub const DDL_FAILED: HaiError = HaiError::new(
        "hai:reldb:020",
        500,
        "结构变更失败",
        "DDL operation failed",
        "DDL 操作に失敗しました",
    );
}
