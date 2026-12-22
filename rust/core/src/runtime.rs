use crate::{HaiError, HaiResult, Id, Module};

/// 与 Node 同名的无状态入口。
#[allow(non_upper_case_globals)]
pub const core: Core = Core {
    r#async: crate::Async,
    error: crate::ErrorOps,
    i18n: crate::I18n,
    #[cfg(all(feature = "native", not(target_arch = "wasm32")))]
    context: crate::Context,
    #[cfg(all(feature = "native", not(target_arch = "wasm32")))]
    logger: crate::Logger(serde_json::Value::Null),
    #[cfg(all(feature = "native", not(target_arch = "wasm32")))]
    typeUtils: crate::TypeUtils,
    #[cfg(all(feature = "native", not(target_arch = "wasm32")))]
    object: crate::Object,
    worker: crate::Worker,
    zodValidation: crate::Validation,
    id: Id,
    array: crate::ArrayOps,
    auth: crate::Auth,
    #[cfg(feature = "control")]
    access: crate::Access,
    #[cfg(feature = "control")]
    config: crate::Config,
    string: crate::StringOps,
    sanitize: crate::Sanitize,
    time: crate::Time,
    module: Module,
};

/// 纯函数分组。原生结果可以用 `?` 传递，业务失败不会抛异常。
#[allow(non_snake_case)]
pub struct Core {
    /// 按输入顺序执行集合运算。
    pub array: crate::ArrayOps,
    /// 回调调度、重试和节流。
    pub r#async: crate::Async,
    /// 会话和权限工具。
    pub auth: crate::Auth,
    /// 生成和校验标识符。
    pub id: Id,
    /// 面向用户的错误。
    pub error: crate::ErrorOps,
    /// 消息和语言选择。
    pub i18n: crate::I18n,
    /// 工作线程。
    pub worker: crate::Worker,
    /// 校验错误映射。
    pub zodValidation: crate::Validation,
    /// 对象工具。
    #[cfg(all(feature = "native", not(target_arch = "wasm32")))]
    pub object: crate::Object,
    /// 类型检查。
    #[cfg(all(feature = "native", not(target_arch = "wasm32")))]
    pub typeUtils: crate::TypeUtils,
    /// 日志服务。
    #[cfg(all(feature = "native", not(target_arch = "wasm32")))]
    pub logger: crate::Logger,
    /// 请求上下文。
    #[cfg(all(feature = "native", not(target_arch = "wasm32")))]
    pub context: crate::Context,
    /// IP、路径策略和限流。
    #[cfg(feature = "control")]
    pub access: crate::Access,
    /// 环境配置。
    #[cfg(feature = "control")]
    pub config: crate::Config,
    /// 结构化日志字段判定。
    pub sanitize: crate::Sanitize,
    /// 字符串转换。
    pub string: crate::StringOps,
    /// 日期格式化与相对时间。
    pub time: crate::Time,
    /// 模块初始化前的共享状态检查。
    pub module: Module,
}

impl Core {
    /// 构造成功结果，保留原始值。
    pub fn ok<T>(&self, data: T) -> HaiResult<T> {
        Ok(data)
    }

    /// 构造失败结果，保留业务错误。
    pub fn err<T>(&self, error: HaiError) -> HaiResult<T> {
        Err(error)
    }
}
