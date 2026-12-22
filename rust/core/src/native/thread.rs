//! 原生独占线程。消息移动到工作线程，关闭时停止接收，允许已执行的用户回调收尾。
use crate::{HaiCommonError as Error, HaiResult, Worker, core};
use serde_json::Value;
use std::{
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    thread::{self, JoinHandle},
};

struct Message<I> {
    input: I,
    context: Value,
    locale: String,
}
type Listener<O> = Arc<dyn Fn(&O) + Send + Sync>;
type Listeners<O> = Arc<Mutex<Vec<Listener<O>>>>;

/// 单线程顺序处理消息。用 terminate 等待退出并取得最后的执行状态。
pub struct WorkerThread<I, O> {
    sender: Option<mpsc::SyncSender<Message<I>>>,
    handle: Option<JoinHandle<HaiResult<()>>>,
    listeners: Listeners<O>,
    stopped: Arc<AtomicBool>,
    status: HaiResult<()>,
}

impl Worker {
    /// 启动一个有状态的原生回调，消息按提交顺序执行。一次只缓存一条待处理消息。
    pub fn start<I: Send + 'static, O: 'static>(
        &self,
        mut entry: impl FnMut(I) -> HaiResult<O> + Send + 'static,
    ) -> HaiResult<WorkerThread<I, O>> {
        let (sender, inbox) = mpsc::sync_channel::<Message<I>>(1);
        let listeners = Listeners::default();
        let subscribers = listeners.clone();
        let stopped = Arc::new(AtomicBool::new(false));
        let shutdown = stopped.clone();
        let handle = thread::Builder::new()
            .name("hai-thread".into())
            .spawn(move || {
                for message in inbox {
                    if shutdown.load(Ordering::Acquire) {
                        break;
                    }
                    core.i18n.runWithLocale(&message.locale, || {
                        core.context.run(&message.context, || {
                            let output = entry(message.input)?;
                            // 订阅者可能在回调里取消订阅，执行期间不得持锁。
                            let snapshot = subscribers
                                .lock()
                                .map_err(|_| Error::SERVICE_UNAVAILABLE)?
                                .clone();
                            for listener in snapshot {
                                listener(&output);
                            }
                            Ok(())
                        })
                    })?;
                }
                Ok(())
            })
            .map_err(|_| Error::SERVICE_UNAVAILABLE)?;
        Ok(WorkerThread {
            sender: Some(sender),
            handle: Some(handle),
            listeners,
            stopped,
            status: Ok(()),
        })
    }
}

impl<I, O> WorkerThread<I, O> {
    /// 非阻塞发送，请求上下文随消息一起传递。队列满时返回 RATE_LIMIT_EXCEEDED。
    pub fn postMessage(&self, input: I) -> HaiResult<()> {
        let sender = self.sender.as_ref().ok_or(Error::SERVICE_UNAVAILABLE)?;
        sender
            .try_send(Message {
                input,
                context: core.context.get(),
                locale: core.i18n.getGlobalLocale(),
            })
            .map_err(|e| match e {
                mpsc::TrySendError::Full(_) => Error::RATE_LIMIT_EXCEEDED,
                mpsc::TrySendError::Disconnected(_) => Error::SERVICE_UNAVAILABLE,
            })
    }

    /// 订阅后续结果，返回取消当前订阅的闭包。回调运行在工作线程，结果仅在本次调用中借用。
    pub fn onMessage<F: Fn(&O) + Send + Sync + 'static>(
        &self,
        callback: F,
    ) -> impl FnOnce() + use<I, O, F> {
        let listener: Listener<O> = Arc::new(callback);
        let subscribers = self.listeners.clone();
        subscribers
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .push(listener.clone());
        move || {
            subscribers
                .lock()
                .unwrap_or_else(|e| e.into_inner())
                .retain(|item| !Arc::ptr_eq(item, &listener));
        }
    }

    /// 是否已经退出。读取状态不会消费线程句柄。
    pub fn exited(&self) -> bool {
        self.handle.as_ref().is_none_or(JoinHandle::is_finished)
    }

    /// 停止接收新消息，等待当前回调安全返回。重复调用返回相同结果。
    pub fn terminate(&mut self) -> HaiResult<()> {
        if let Some(handle) = self.handle.take() {
            self.stop();
            self.status = if handle.thread().id() == thread::current().id() {
                Err(Error::SERVICE_UNAVAILABLE)
            } else {
                handle.join().unwrap_or(Err(Error::SERVICE_UNAVAILABLE))
            };
        }
        self.status
    }

    fn stop(&mut self) {
        self.stopped.store(true, Ordering::Release);
        self.sender.take();
    }
}

impl<I, O> Drop for WorkerThread<I, O> {
    fn drop(&mut self) {
        self.stop();
    }
}
