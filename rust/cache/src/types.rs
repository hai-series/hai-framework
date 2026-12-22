use hai_core::HaiError;

/// 内存和 Redis 后端使用的缓存错误码。
pub struct HaiCacheError;

impl HaiCacheError {
    /// 无法建立缓存连接。
    pub const CONNECTION_FAILED: HaiError = HaiError::new(
        "hai:cache:001",
        500,
        "缓存连接失败",
        "Cache connection failed",
        "キャッシュ接続に失敗しました",
    );
    /// 宿主值无法序列化。
    pub const SERIALIZATION_FAILED: HaiError = HaiError::new(
        "hai:cache:003",
        500,
        "缓存值序列化失败",
        "Cache serialization failed",
        "キャッシュのシリアライズに失敗しました",
    );
    /// 存储快照无法解析。
    pub const DESERIALIZATION_FAILED: HaiError = HaiError::new(
        "hai:cache:004",
        500,
        "缓存值反序列化失败",
        "Cache deserialization failed",
        "キャッシュのデシリアライズに失敗しました",
    );
    /// 一次遍历期间的集群拓扑发生变化，调用者须重新发起遍历。
    pub const SCAN_TOPOLOGY_CHANGED: HaiError = HaiError::new(
        "hai:cache:014",
        409,
        "扫描拓扑已变化",
        "Scan topology changed",
        "スキャンのトポロジーが変更されました",
    );
    /// 集群命令涉及多个槽。
    pub const CROSS_SLOT: HaiError = HaiError::new(
        "hai:cache:015",
        400,
        "跨槽操作",
        "Cross-slot operation",
        "異なるスロットの操作",
    );
    /// 要修改的列表不存在。
    pub const KEY_NOT_FOUND: HaiError = HaiError::new(
        "hai:cache:005",
        404,
        "键不存在",
        "Key not found",
        "キーが存在しません",
    );
    /// 数据类型不符、整数溢出、条件替换参数错误等操作失败。
    pub const OPERATION_FAILED: HaiError = HaiError::new(
        "hai:cache:002",
        500,
        "缓存操作失败",
        "Cache operation failed",
        "キャッシュ操作に失敗しました",
    );
    /// 关闭后或初始化前的调用。
    pub const NOT_INITIALIZED: HaiError = HaiError::new(
        "hai:cache:010",
        500,
        "缓存未初始化",
        "Cache not initialized",
        "キャッシュが初期化されていません",
    );
    /// 配置或生产环境限制。
    pub const CONFIG_ERROR: HaiError = HaiError::new(
        "hai:cache:012",
        500,
        "缓存配置无效",
        "Invalid cache configuration",
        "キャッシュ設定が無効です",
    );
    /// 游标或扫描数量错误。
    pub const INVALID_SCAN: HaiError = HaiError::new(
        "hai:cache:013",
        400,
        "扫描参数无效",
        "Invalid scan options",
        "スキャン設定が無効です",
    );
    /// 写入选项互斥或期限非法。
    pub const INVALID_SET_OPTIONS: HaiError = HaiError::new(
        "hai:cache:016",
        400,
        "写入选项无效",
        "Invalid set options",
        "書き込み設定が無効です",
    );
    /// 请求超时。
    pub const TIMEOUT: HaiError = HaiError::new(
        "hai:cache:006",
        504,
        "请求超时",
        "Request timeout",
        "リクエストがタイムアウトしました",
    );
    /// 不支持的后端类型。
    pub const UNSUPPORTED_TYPE: HaiError = HaiError::new(
        "hai:cache:011",
        400,
        "不支持的后端类型",
        "Unsupported backend type",
        "サポート対象外のバックエンドです",
    );
}
