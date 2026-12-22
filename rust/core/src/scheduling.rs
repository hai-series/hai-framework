//! 回调调度策略。定时器、任务唤醒与异常对象属于调用方的运行时。
#![allow(non_snake_case)]

/// 运行时无关的调度工具，无需维护全局执行器。
pub struct Async;

/// 与 Node 端一致，次数包含首次调用。
#[derive(Clone, Copy, Debug)]
pub struct RetryOptions {
    /// 传入 0 时仍尝试一次。
    pub maxRetries: u32,
    /// 两次调用之间的等待时长，毫秒。
    pub delay: u64,
}

impl Default for RetryOptions {
    fn default() -> Self {
        Self {
            maxRetries: 3,
            delay: 1000,
        }
    }
}

impl Async {
    /// 兼容 JS 的非整数输入与 NaN 比较语义。
    pub fn attempts(&self, limit: f64) -> f64 {
        if limit < 1.0 { 1.0 } else { limit }
    }

    /// 非法并发度与合法的空队列需要分别处理。
    pub fn workerCount(&self, len: usize, concurrency: f64) -> Option<usize> {
        (concurrency.fract() == 0.0 && (1.0..=9_007_199_254_740_991.0).contains(&concurrency))
            .then(|| len.min(concurrency as usize))
    }

    /// 仅前沿触发，不调度额外的尾部调用。
    pub fn throttle(&self, now: f64, last: f64, interval: f64) -> bool {
        now - last >= interval
    }

    /// 同步原生重试。通过注入等待函数复用已有计时器或测试时钟。
    pub fn retry<T, E>(
        &self,
        mut run: impl FnMut() -> Result<T, E>,
        options: RetryOptions,
        mut wait: impl FnMut(std::time::Duration),
    ) -> Result<T, E> {
        let attempts = self.attempts(f64::from(options.maxRetries)) as u32;
        for _ in 1..attempts {
            if let Ok(value) = run() {
                return Ok(value);
            }
            wait(std::time::Duration::from_millis(options.delay));
        }
        run()
    }

    /// 顺序回调，第一个错误终止后续操作。
    pub fn serial<T, R, E>(
        &self,
        items: &[T],
        mut run: impl FnMut(&T, usize) -> Result<R, E>,
    ) -> Result<Vec<R>, E> {
        items.iter().enumerate().map(|(i, v)| run(v, i)).collect()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn retry_waits_only_between_failures() {
        let mut calls = 0;
        let mut waits = Vec::new();
        let result = Async.retry(
            || {
                calls += 1;
                Err::<(), _>(calls)
            },
            RetryOptions::default(),
            |delay| waits.push(delay.as_millis()),
        );
        assert_eq!(result, Err(3));
        assert_eq!(waits, [1000, 1000]);
        assert_eq!(Async.workerCount(0, 1.), Some(0));
        assert_eq!(Async.workerCount(1, 0.), None);
        assert_eq!(Async.workerCount(1, f64::NAN), None);
        assert!(Async.throttle(111., 100., 11.));
    }
}
