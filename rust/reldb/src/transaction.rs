//! 事务边界同时供异步驱动和原生连接使用，数据库控制语句不接受业务参数。

/// 回调结果决定提交或回滚。清理失败必须丢弃连接。
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u8)]
pub enum TransactionAction {
    /// 在已开启的事务内调用业务操作。
    Work,
    /// 提交一次。
    Commit,
    /// 回滚一次。
    Rollback,
    /// 返回回调结果。
    Return,
    /// 丢弃连接并返回驱动错误。
    Discard,
    /// 保留原业务错误并附加回滚失败诊断。
    CleanupError,
}

impl TransactionAction {
    /// 开始、执行、收尾全部由同一张转换表决定，任何状态都不会自动重放写操作。
    pub fn next(previous: Option<Self>, success: bool) -> Self {
        use TransactionAction::*;
        match (previous, success) {
            (None, true) => Work,
            (Some(Work), true) => Commit,
            (Some(Work), false) => Rollback,
            (Some(Commit | Rollback), true) => Return,
            (Some(Rollback), false) => CleanupError,
            _ => Discard,
        }
    }
}

/// 两步写入只能在明确的唯一键冲突后继续。目标不存在时保留第一次冲突。
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
#[repr(u8)]
pub enum UpsertAction {
    /// 返回原插入结果。
    Inserted,
    /// 仅按已校验的目标主键执行更新。
    Update,
    /// 返回更新结果，包括驱动失败。
    Updated,
}

impl UpsertAction {
    /// 插入成功或其他错误均不得触发第二条写操作。
    pub fn after_insert(code: &[u8]) -> Self {
        if code == crate::HaiReldbError::DUPLICATE_ENTRY.code.as_bytes() {
            Self::Update
        } else {
            Self::Inserted
        }
    }
    /// FOUND_ROWS 返回匹配的记录数。更新失败时 changes 为空。
    pub fn after_update(changes: Option<usize>) -> Self {
        if changes == Some(0) {
            Self::Inserted
        } else {
            Self::Updated
        }
    }
}
