//! 仅传递调度数值，Promise 和定时器始终由宿主管理。
use hai_core::core;

#[unsafe(no_mangle)]
pub extern "C" fn attempts(limit: f64) -> f64 {
    core.r#async.attempts(limit)
}

#[unsafe(no_mangle)]
pub extern "C" fn worker_count(length: usize, concurrency: f64) -> f64 {
    core.r#async
        .workerCount(length, concurrency)
        .map_or(-1., |count| count as f64)
}

#[unsafe(no_mangle)]
pub extern "C" fn throttle(now: f64, last: f64, interval: f64) -> bool {
    core.r#async.throttle(now, last, interval)
}
