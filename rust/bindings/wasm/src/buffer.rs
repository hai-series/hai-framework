//! 单线程实例复用一个缓冲区，容量与 Web Crypto 单次取随机数的上限一致。
//! 宿主只在两次同步调用之间写入线性内存，Rust 始终通过有界切片访问。
use std::cell::RefCell;

const CAPACITY: usize = 65536;
thread_local! {
    static BYTES: RefCell<[u8; CAPACITY]> = const { RefCell::new([0; CAPACITY]) };
}

#[unsafe(no_mangle)]
pub extern "C" fn input() -> *mut u8 {
    BYTES.with(|bytes| bytes.as_ptr().cast())
}

pub fn read(len: usize, op: impl FnOnce(&[u8]) -> bool) -> bool {
    BYTES.with(|slot| {
        slot.try_borrow()
            .is_ok_and(|bytes| bytes.get(..len).is_some_and(op))
    })
}

#[cfg(any(feature = "core", feature = "cache"))]
pub fn write(len: usize, op: impl FnOnce(&mut [u8])) -> bool {
    BYTES.with(|slot| {
        let Ok(mut bytes) = slot.try_borrow_mut() else {
            return false;
        };
        let Some(target) = bytes.get_mut(..len) else {
            return false;
        };
        op(target);
        true
    })
}
