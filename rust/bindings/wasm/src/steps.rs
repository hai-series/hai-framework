//! 每个运行时在独立实例中存储步骤位置；只向 JS 交付当前要调用的回调。
use hai_core::{RuntimeAction, RuntimePlan};
use std::cell::RefCell;

thread_local! {
    static STEPS: RefCell<RuntimePlan> = RefCell::new(RuntimePlan::default());
}

#[unsafe(no_mangle)]
pub extern "C" fn begin_steps(start: bool, len: usize) {
    STEPS.with_borrow_mut(|state| state.begin(start, len));
}

#[unsafe(no_mangle)]
pub extern "C" fn step_ready() -> bool {
    STEPS.with_borrow(|state| state.isInitialized())
}

#[unsafe(no_mangle)]
pub extern "C" fn step_complete(ok: bool, enabled: bool) {
    STEPS.with_borrow_mut(|state| state.complete(ok, enabled))
}

#[unsafe(no_mangle)]
pub extern "C" fn step_action() -> f64 {
    STEPS.with_borrow_mut(|state| match state.action() {
        RuntimeAction::Done => -1.,
        RuntimeAction::Enabled(i) => i as f64 * 3.,
        RuntimeAction::Start(i) => i as f64 * 3. + 1.,
        RuntimeAction::Close(i) => i as f64 * 3. + 2.,
    })
}
