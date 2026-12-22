use crate::buffer::read;
use hai_reldb::reldb;

#[unsafe(no_mangle)]
pub extern "C" fn identifier(len: usize) -> bool {
    read(len, |bytes| reldb.isIdentifier(bytes))
}

#[unsafe(no_mangle)]
pub extern "C" fn statement_slot(len: usize) -> i32 {
    let mut slot = -1;
    read(len, |bytes| {
        slot = reldb.statementSlot(bytes).map_or(-1, i32::from);
        true
    });
    slot
}

/// 事务驱动只提交前一步的执行结果，不保存 JS 回调。
#[unsafe(no_mangle)]
pub extern "C" fn tx_action(phase: u8, success: bool) -> u8 {
    use hai_reldb::TransactionAction::{self, Commit, Rollback, Work};
    TransactionAction::next(
        match phase {
            0 => Some(Work),
            1 => Some(Commit),
            2 => Some(Rollback),
            _ => None,
        },
        success,
    ) as u8
}

#[unsafe(no_mangle)]
pub extern "C" fn wal_budget(elapsed: f64) -> u32 {
    reldb.walBudget(elapsed)
}
#[unsafe(no_mangle)]
pub extern "C" fn wal_retry(len: usize, elapsed: f64) -> u32 {
    let mut wait = 0;
    read(len, |code| {
        wait = reldb.walRetry(code, elapsed).unwrap_or_default();
        true
    });
    wait
}

/// 插入后读取错误码；更新后只读取驱动报告的匹配数，不接收行数据。
#[unsafe(no_mangle)]
pub extern "C" fn upsert_action(len: i32, changes: f64) -> u8 {
    use hai_reldb::UpsertAction;
    if len < 0 {
        let count = (changes.is_finite() && changes >= 0.0).then_some(changes as usize);
        return UpsertAction::after_update(count) as u8;
    }
    let mut action = UpsertAction::Inserted;
    read(len as usize, |code| {
        action = UpsertAction::after_insert(code);
        true
    });
    action as u8
}
