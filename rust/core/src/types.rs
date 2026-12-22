use std::fmt;

/// 与 Node 的成功和失败分支对应，缺失值用 `Option` 表示。
pub type HaiResult<T> = Result<T, HaiError>;

/// 原生调用方可在展示边界选择语言，无需修改进程全局状态。
#[derive(Clone, Copy, Debug)]
pub enum Locale {
    /// 简体中文。
    ZhCn,
    /// 英文。
    EnUs,
    /// 日文。
    JaJp,
}

/// 可跨模块传递的稳定业务错误。仅使用静态消息，避免将 SQL、参数或路径带入输出。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[allow(non_snake_case)]
pub struct HaiError {
    /// 完整错误码，如 `hai:cache:016`。
    pub code: &'static str,
    /// 对应的 HTTP 状态。
    pub httpStatus: u16,
    /// 默认英文诊断。
    pub message: &'static str,
    zh: &'static str,
    ja: &'static str,
}

impl HaiError {
    /// 以错误码、状态和中英日消息声明错误。
    pub const fn new(
        code: &'static str,
        status: u16,
        zh: &'static str,
        en: &'static str,
        ja: &'static str,
    ) -> Self {
        Self {
            code,
            httpStatus: status,
            message: en,
            zh,
            ja,
        }
    }

    /// 返回指定语言下的提示。
    pub fn localized(&self, locale: Locale) -> &'static str {
        match locale {
            Locale::ZhCn => self.zh,
            Locale::EnUs => self.message,
            Locale::JaJp => self.ja,
        }
    }
}

impl fmt::Display for HaiError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{} {}", self.code, self.message)
    }
}

impl std::error::Error for HaiError {}

/// 与 Node 的 HaiCommonError 对应的通用错误。
pub struct HaiCommonError;

impl HaiCommonError {
    /// 模块未初始化。
    pub const NOT_INITIALIZED: HaiError = HaiError::new(
        "hai:common:001",
        500,
        "模块未初始化",
        "Module not initialized",
        "モジュールが初期化されていません",
    );
    /// 初始化失败。
    pub const INIT_FAILED: HaiError = HaiError::new(
        "hai:common:002",
        500,
        "初始化失败",
        "Initialization failed",
        "初期化に失敗しました",
    );
    /// 正在初始化。
    pub const INIT_IN_PROGRESS: HaiError = HaiError::new(
        "hai:common:004",
        500,
        "正在初始化",
        "Initialization in progress",
        "初期化中です",
    );
    /// 未授权。
    pub const UNAUTHORIZED: HaiError = HaiError::new(
        "hai:common:100",
        401,
        "未授权",
        "Unauthorized",
        "認証が必要です",
    );
    /// 禁止访问。
    pub const FORBIDDEN: HaiError = HaiError::new(
        "hai:common:101",
        403,
        "禁止访问",
        "Forbidden",
        "アクセスが拒否されました",
    );
    /// 令牌已过期。
    pub const TOKEN_EXPIRED: HaiError = HaiError::new(
        "hai:common:102",
        401,
        "令牌已过期",
        "Token expired",
        "トークンの有効期限が切れています",
    );
    /// 令牌无效。
    pub const TOKEN_INVALID: HaiError = HaiError::new(
        "hai:common:103",
        401,
        "令牌无效",
        "Invalid token",
        "トークンが無効です",
    );
    /// 请求被拒绝。
    pub const REQUEST_ACCESS_DENIED: HaiError = HaiError::new(
        "hai:common:104",
        403,
        "请求被拒绝",
        "Request denied",
        "リクエストが拒否されました",
    );
    /// 校验失败。
    pub const VALIDATION_ERROR: HaiError = HaiError::new(
        "hai:common:200",
        400,
        "校验失败",
        "Validation failed",
        "検証に失敗しました",
    );
    /// 无效请求。
    pub const INVALID_REQUEST: HaiError = HaiError::new(
        "hai:common:201",
        400,
        "无效请求",
        "Invalid request",
        "無効なリクエストです",
    );
    /// 缺少参数。
    pub const PARAMETER_MISSING: HaiError = HaiError::new(
        "hai:common:202",
        400,
        "缺少参数",
        "Missing parameter",
        "パラメータが不足しています",
    );
    /// 请求过于频繁。
    pub const RATE_LIMIT_EXCEEDED: HaiError = HaiError::new(
        "hai:common:203",
        429,
        "请求过于频繁",
        "Rate limit exceeded",
        "リクエスト数が上限を超えました",
    );
    /// 资源不存在。
    pub const NOT_FOUND: HaiError = HaiError::new(
        "hai:common:300",
        404,
        "资源不存在",
        "Resource not found",
        "リソースが見つかりません",
    );
    /// 资源已存在。
    pub const ALREADY_EXISTS: HaiError = HaiError::new(
        "hai:common:301",
        409,
        "资源已存在",
        "Resource already exists",
        "リソースは既に存在します",
    );
    /// 资源冲突。
    pub const CONFLICT: HaiError = HaiError::new(
        "hai:common:302",
        409,
        "资源冲突",
        "Resource conflict",
        "リソースが競合しています",
    );
    /// 接口调用失败。
    pub const API_ERROR: HaiError = HaiError::new(
        "hai:common:400",
        502,
        "接口调用失败",
        "API request failed",
        "API 呼び出しに失敗しました",
    );
    /// 网络错误。
    pub const NETWORK_ERROR: HaiError = HaiError::new(
        "hai:common:401",
        502,
        "网络错误",
        "Network error",
        "ネットワークエラー",
    );
    /// 请求超时。
    pub const TIMEOUT: HaiError = HaiError::new(
        "hai:common:402",
        504,
        "请求超时",
        "Request timeout",
        "リクエストがタイムアウトしました",
    );
    /// 服务不可用。
    pub const SERVICE_UNAVAILABLE: HaiError = HaiError::new(
        "hai:common:403",
        503,
        "服务不可用",
        "Service unavailable",
        "サービスを利用できません",
    );
    /// 内部错误。
    pub const INTERNAL_ERROR: HaiError = HaiError::new(
        "hai:common:500",
        500,
        "内部错误",
        "Internal error",
        "内部エラー",
    );
    /// 数据库错误。
    pub const DATABASE_ERROR: HaiError = HaiError::new(
        "hai:common:501",
        500,
        "数据库错误",
        "Database error",
        "データベースエラー",
    );
    /// 未知错误。
    pub const UNKNOWN_ERROR: HaiError = HaiError::new(
        "hai:common:599",
        500,
        "未知错误",
        "Unknown error",
        "不明なエラー",
    );
}

/// 与 Node 的 HaiConfigError 对应的配置错误。
pub struct HaiConfigError;

impl HaiConfigError {
    /// 未找到配置文件。
    pub const CONFIG_FILE_NOT_FOUND: HaiError = HaiError::new(
        "hai:core:010",
        500,
        "未找到配置文件",
        "Config file not found",
        "設定ファイルが見つかりません",
    );
    /// 配置解析失败。
    pub const CONFIG_PARSE_ERROR: HaiError = HaiError::new(
        "hai:core:011",
        500,
        "配置解析失败",
        "Config parsing failed",
        "設定の解析に失敗しました",
    );
    /// 配置校验失败。
    pub const CONFIG_VALIDATION_ERROR: HaiError = HaiError::new(
        "hai:core:012",
        500,
        "配置校验失败",
        "Config validation failed",
        "設定の検証に失敗しました",
    );
    /// 缺少环境变量。
    pub const CONFIG_ENV_VAR_MISSING: HaiError = HaiError::new(
        "hai:core:013",
        500,
        "缺少环境变量",
        "Missing environment variable",
        "環境変数が不足しています",
    );
    /// 尚未加载配置。
    pub const CONFIG_NOT_LOADED: HaiError = HaiError::new(
        "hai:core:014",
        500,
        "尚未加载配置",
        "Config not loaded",
        "設定が読み込まれていません",
    );
}
