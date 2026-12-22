//! 结构化调用使用独立的输入和输出区。所有长度均为字节数。
//! 仅在宿主写完输入后借用切片，输出在下一次调用前有效。
use serde_json::Value;
use std::cell::RefCell;
thread_local! {
    static REQUEST: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
    static RESPONSE: RefCell<Vec<u8>> = const { RefCell::new(Vec::new()) };
}

#[unsafe(no_mangle)]
pub extern "C" fn reserve(len: usize) -> *mut u8 {
    REQUEST.with_borrow_mut(|buf| {
        if buf.len() < len {
            if buf.try_reserve(len - buf.len()).is_err() {
                return std::ptr::null_mut();
            }
            buf.resize(len, 0);
        }
        buf.as_mut_ptr()
    })
}

pub fn read<T>(len: usize, op: impl FnOnce(&[u8]) -> T) -> T {
    REQUEST.with_borrow(|buf| op(buf.get(..len).unwrap_or_default()))
}

pub fn reply(value: &Value) {
    RESPONSE.with_borrow_mut(|buf| {
        buf.clear();
        serde_json::to_writer(buf, value).expect("JSON result");
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn response() -> *const u8 {
    RESPONSE.with_borrow(|buf| buf.as_ptr())
}

#[unsafe(no_mangle)]
pub extern "C" fn response_len() -> usize {
    RESPONSE.with_borrow(Vec::len)
}

/// 原样送回已完成的 JSON 快照，不经过二次 JSON 编解码。
#[cfg(all(feature = "memory", target_arch = "wasm32"))]
pub fn reply_snapshot(bytes: &[u8]) {
    RESPONSE.with_borrow_mut(|buf| {
        buf.clear();
        buf.extend_from_slice(bytes);
    });
}
