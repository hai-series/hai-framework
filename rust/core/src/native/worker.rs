//! 有界原生任务池。按需创建线程，关闭拒绝排队任务，已运行的回调允许安全退出。
use crate::{Async, HaiCommonError as Error, HaiResult, Worker, core};
use std::{
    collections::VecDeque,
    sync::{Arc, Condvar, Mutex, mpsc},
    time::Duration,
};

/// 线程池配置，时间单位毫秒。
#[derive(Clone, Copy)]
pub struct WorkerPoolOptions {
    /// 最多同时运行的回调。
    pub maxWorkers: usize,
    /// 最多等待任务数量，允许为零。
    pub maxQueuedJobs: usize,
    /// 闲置后自动退出。不指定时线程存活到 close。
    pub idleTimeoutMs: Option<u32>,
}
type Job = Box<dyn FnOnce() + Send>;
#[derive(Default)]
struct Queue {
    closed: bool,
    threads: usize,
    busy: usize,
    jobs: VecDeque<Job>,
}
struct Pool {
    options: WorkerPoolOptions,
    queue: Mutex<Queue>,
    ready: Condvar,
}
/// 调用方持有任务池，在最后一个句柄释放时关闭。
pub struct WorkerPool<I, O> {
    pool: Arc<Pool>,
    run: Arc<dyn Fn(I) -> HaiResult<O> + Send + Sync>,
}
impl Worker {
    /// 每次调用按任务提交时的上下文和语言执行。
    pub fn createPool<I: Send + 'static, O: Send + 'static>(
        &self,
        run: impl Fn(I) -> HaiResult<O> + Send + Sync + 'static,
        options: WorkerPoolOptions,
    ) -> HaiResult<WorkerPool<I, O>> {
        if !self.validOptions(
            options.maxWorkers as f64,
            options.maxQueuedJobs as f64,
            options.idleTimeoutMs.map(f64::from),
        ) {
            return Err(Error::VALIDATION_ERROR);
        }
        Ok(WorkerPool {
            pool: Arc::new(Pool {
                options,
                queue: Mutex::default(),
                ready: Condvar::new(),
            }),
            run: Arc::new(run),
        })
    }
}
impl Pool {
    fn work(&self) {
        let mut queue = self.queue.lock().unwrap_or_else(|e| e.into_inner());
        while !queue.closed {
            if let Some(job) = queue.jobs.pop_front() {
                queue.busy += 1;
                drop(queue);
                let _ = std::panic::catch_unwind(std::panic::AssertUnwindSafe(job));
                queue = self.queue.lock().unwrap_or_else(|e| e.into_inner());
                queue.busy -= 1;
            } else if let Some(ms) = self.options.idleTimeoutMs {
                let (guard, status) = self
                    .ready
                    .wait_timeout(queue, Duration::from_millis(ms.into()))
                    .unwrap_or_else(|e| e.into_inner());
                queue = guard;
                if status.timed_out() && queue.jobs.is_empty() {
                    break;
                }
            } else {
                queue = self.ready.wait(queue).unwrap_or_else(|e| e.into_inner());
            }
        }
        queue.threads -= 1;
    }
}
impl<I, O> WorkerPool<I, O> {
    /// 停止接收任务，释放尚未执行的闭包和等待中的接收者。
    pub fn close(&self) {
        let mut q = self.pool.queue.lock().unwrap_or_else(|e| e.into_inner());
        q.closed = true;
        let pending = std::mem::take(&mut q.jobs);
        drop(q);
        self.pool.ready.notify_all();
        drop(pending);
    }
}
impl<I, O> Drop for WorkerPool<I, O> {
    fn drop(&mut self) {
        self.close()
    }
}
impl<I: Send + 'static, O: Send + 'static> WorkerPool<I, O> {
    /// 非阻塞提交。队列已满时立即返回限流错误。
    pub fn submit(&self, input: I) -> HaiResult<mpsc::Receiver<HaiResult<O>>> {
        let (tx, rx) = mpsc::channel();
        let run = self.run.clone();
        let lang = core.i18n.getGlobalLocale();
        let ctx = core.context.get();
        let opts = self.pool.options;
        let mut q = self
            .pool
            .queue
            .lock()
            .map_err(|_| Error::SERVICE_UNAVAILABLE)?;
        if q.closed {
            return Err(Error::SERVICE_UNAVAILABLE);
        }
        let count = q.busy + q.jobs.len();
        if !core.worker.accepts(
            count as u64,
            opts.maxWorkers as u64,
            count.saturating_sub(opts.maxWorkers) as u64,
            opts.maxQueuedJobs as u64,
        ) {
            return Err(Error::RATE_LIMIT_EXCEEDED);
        }
        if count >= q.threads && q.threads < opts.maxWorkers {
            let task = self.pool.clone();
            std::thread::Builder::new()
                .name("hai-worker".into())
                .spawn(move || task.work())
                .map_err(|_| Error::SERVICE_UNAVAILABLE)?;
            q.threads += 1;
        }
        q.jobs.push_back(Box::new(move || {
            let result = core
                .i18n
                .runWithLocale(&lang, || core.context.run(&ctx, || run(input)));
            let _ = tx.send(result);
        }));
        drop(q);
        self.pool.ready.notify_one();
        Ok(rx)
    }
    /// 提交并等待一次执行结束。
    pub fn run(&self, input: I) -> HaiResult<O> {
        self.submit(input)?
            .recv()
            .unwrap_or(Err(Error::SERVICE_UNAVAILABLE))
    }
}

impl Async {
    /// 暂停当前线程。
    pub fn delay(&self, ms: u64) {
        std::thread::sleep(Duration::from_millis(ms))
    }
    /// 超时只终止等待，运行中的任务仍可以清理自身资源。
    pub fn withTimeout<T: Send + 'static>(
        &self,
        run: impl FnOnce() -> HaiResult<T> + Send + 'static,
        ms: u64,
    ) -> HaiResult<T> {
        let (tx, rx) = mpsc::channel();
        std::thread::Builder::new()
            .spawn(move || {
                let _ = tx.send(run());
            })
            .map_err(|_| Error::SERVICE_UNAVAILABLE)?;
        rx.recv_timeout(Duration::from_millis(ms))
            .unwrap_or_else(|e| {
                Err(match e {
                    mpsc::RecvTimeoutError::Timeout => Error::TIMEOUT,
                    _ => Error::SERVICE_UNAVAILABLE,
                })
            })
    }
    /// 有限并发处理，返回顺序与输入一致。
    pub fn parallel<I: Sync, O: Send>(
        &self,
        items: &[I],
        run: impl Fn(&I, usize) -> HaiResult<O> + Sync,
        concurrency: usize,
    ) -> HaiResult<Vec<O>> {
        let count = self
            .workerCount(items.len(), concurrency as f64)
            .ok_or(Error::VALIDATION_ERROR)?;
        let mut output: Vec<Option<O>> = (0..items.len()).map(|_| None).collect();
        let next = std::sync::atomic::AtomicUsize::new(0);
        let ctx = core.context.get();
        let lang = core.i18n.getGlobalLocale();
        std::thread::scope(|scope| {
            let mut handles = Vec::new();
            let mut status = Ok(());
            for _ in 0..count {
                let worker = std::thread::Builder::new().spawn_scoped(scope, || {
                    core.i18n.runWithLocale(&lang, || {
                        core.context.run(&ctx, || {
                            let mut chunk = Vec::new();
                            loop {
                                let i = next.fetch_add(1, std::sync::atomic::Ordering::Relaxed);
                                let Some(v) = items.get(i) else { break };
                                chunk.push((i, run(v, i)?));
                            }
                            Ok::<_, crate::HaiError>(chunk)
                        })
                    })
                });
                match worker {
                    Ok(handle) => handles.push(handle),
                    Err(_) => {
                        status = Err(Error::SERVICE_UNAVAILABLE);
                        break;
                    }
                }
            }
            // 首个错误也必须等待其余句柄，防止 scope 在隐式 join 时重新抛出线程异常。
            for handle in handles {
                match handle.join().unwrap_or(Err(Error::SERVICE_UNAVAILABLE)) {
                    Ok(chunk) => {
                        for (i, v) in chunk {
                            output[i] = Some(v);
                        }
                    }
                    Err(error) if status.is_ok() => status = Err(error),
                    Err(_) => (),
                }
            }
            status?;
            output
                .into_iter()
                .map(|v| v.ok_or(Error::INTERNAL_ERROR))
                .collect()
        })
    }
    /// 同一闭包共用一个线程和单个待处理槽，仅执行最后一次提交。
    pub fn debounce<T: Send + 'static>(
        &self,
        run: impl Fn(T) + Send + 'static,
        ms: u64,
    ) -> HaiResult<impl Fn(T) + Send + Sync> {
        let state = Arc::new(Mutex::new(None));
        let task = state.clone();
        let (wake, receiver) = mpsc::sync_channel::<()>(1);
        std::thread::Builder::new()
            .spawn(move || {
                while receiver.recv().is_ok() {
                    while receiver.recv_timeout(Duration::from_millis(ms)).is_ok() {}
                    let next = task.lock().unwrap_or_else(|e| e.into_inner()).take();
                    if let Some(v) = next {
                        run(v)
                    }
                }
            })
            .map_err(|_| Error::SERVICE_UNAVAILABLE)?;
        Ok(move |input| {
            *state.lock().unwrap_or_else(|e| e.into_inner()) = Some(input);
            let _ = wake.try_send(());
        })
    }
}
