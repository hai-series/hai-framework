use std::env;

/// 仅包含需要的进程环境。字段名与部署变量一致。
#[derive(Default)]
#[allow(non_snake_case)]
pub struct Environment {
    /// Node 运行环境。
    pub NODE_ENV: Option<String>,
    /// hai 运行环境。
    pub HAI_CORE_ENV: Option<String>,
    /// 显式端到端测试标记。
    pub HAI_E2E: Option<String>,
    /// 显式模拟端到端测试标记。
    pub HAI_E2E_MOCK: Option<String>,
}

impl Environment {
    /// 在每次初始化时读取，不能由外部请求覆盖。
    pub fn current() -> Self {
        Self {
            NODE_ENV: env::var("NODE_ENV").ok(),
            HAI_CORE_ENV: env::var("HAI_CORE_ENV").ok(),
            HAI_E2E: env::var("HAI_E2E").ok(),
            HAI_E2E_MOCK: env::var("HAI_E2E_MOCK").ok(),
        }
    }
}
