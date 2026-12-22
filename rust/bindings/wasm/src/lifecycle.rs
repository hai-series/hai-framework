//! 每个包使用单独的 WASM 实例，关闭等待的状态不会跨模块共享。
use hai_core::Lifecycle;
use std::cell::Cell;

thread_local! {
    static STATE: Cell<Lifecycle> = const { Cell::new(Lifecycle::Idle) };
}

#[unsafe(no_mangle)]
pub extern "C" fn lifecycle(event: u8) -> u8 {
    let mut state = STATE.get();
    let result = match event {
        0 => u8::from(state.begin_init()),
        1 => {
            state.finish_init();
            0
        }
        2 => state.begin_close() as u8,
        3 => {
            state.finish_close();
            0
        }
        _ => u8::MAX,
    };
    STATE.set(state);
    result
}
