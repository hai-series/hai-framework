use crate::Environment;

/// 模块环境策略。
pub struct Module;

impl Module {
    /// 任一生产标记要求共享状态，仅显式测试标记 1 豁免。
    #[allow(non_snake_case)]
    pub fn requiresSharedState(&self, env: &Environment) -> bool {
        self.sharedRequired(
            env.NODE_ENV.as_deref() == Some("production"),
            env.HAI_CORE_ENV.as_deref() == Some("production"),
            env.HAI_E2E.as_deref() == Some("1"),
            env.HAI_E2E_MOCK.as_deref() == Some("1"),
        )
    }

    /// 桥接层传入环境标志，原生和 JS 复用同一判定。
    #[allow(non_snake_case)]
    pub fn sharedRequired(&self, node_prod: bool, hai_prod: bool, e2e: bool, mock: bool) -> bool {
        (node_prod || hai_prod) && !e2e && !mock
    }
}

/// 生命周期的并发控制。连接、Promise 与等待调度由宿主持有。
#[derive(Default, Debug, Clone, Copy, Eq, PartialEq)]
pub enum Lifecycle {
    /// 可执行初始化或清理。
    #[default]
    Idle,
    /// 已取得初始化权，旧资源正在移交。
    Initializing,
    /// 关闭请求先等待同一轮初始化结束。
    Waiting,
    /// 正在清理资源，此时合并关闭请求。
    Closing,
}

/// 收到关闭请求后，宿主按此指令调度已有 Promise。
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u8)]
pub enum CloseAction {
    /// 创建并立即执行关闭任务。
    Start,
    /// 初始化完成后执行关闭任务。
    Wait,
    /// 复用已有的关闭任务。
    Join,
}

impl Lifecycle {
    /// 最多一个初始化任务，关闭期间拒绝重新初始化。
    pub fn begin_init(&mut self) -> bool {
        if *self != Self::Idle {
            return false;
        }
        *self = Self::Initializing;
        true
    }
    /// 无论成功或失败，都将唯一的资源所有权交还给宿主。
    pub fn finish_init(&mut self) {
        *self = match *self {
            Self::Initializing => Self::Idle,
            Self::Waiting => Self::Closing,
            state => state,
        };
    }
    /// 已请求的关闭不能被后来的初始化抢先。
    pub fn begin_close(&mut self) -> CloseAction {
        match *self {
            Self::Idle => {
                *self = Self::Closing;
                CloseAction::Start
            }
            Self::Initializing => {
                *self = Self::Waiting;
                CloseAction::Wait
            }
            _ => CloseAction::Join,
        }
    }
    /// 释放失败的资源仍由宿主持有，可再次执行清理。
    pub fn finish_close(&mut self) {
        if *self == Self::Closing {
            *self = Self::Idle;
        }
    }
}

/// 类型安全的未初始化返回值。调用时按结果泛型推断目标类型。
pub struct NotInitializedKit(crate::HaiError);
impl NotInitializedKit {
    /// 返回模块自己的错误码。
    pub fn error(&self) -> crate::HaiError {
        self.0
    }
    /// 生成任意业务返回类型的失败结果。
    pub fn result<T>(&self) -> crate::HaiResult<T> {
        Err(self.error())
    }
    /// 获取一个可调用的失败处理器。
    pub fn proxy<T>(&self) -> impl Fn() -> crate::HaiResult<T> + '_ {
        || self.result()
    }
}
impl Module {
    /// 为未初始化阶段绑定稳定错误。
    #[allow(non_snake_case)]
    pub fn createNotInitializedKit(&self, error: crate::HaiError) -> NotInitializedKit {
        NotInitializedKit(error)
    }
}
