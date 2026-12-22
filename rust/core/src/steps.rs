//! 依赖按声明顺序启动，逆序清理。失败时保留未完成的清理义务。
#![allow(non_snake_case)]
use crate::{HaiResult, Module};

/// 宿主下一次需要调用的操作。
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum RuntimeAction {
    /// 调用步骤的启用条件。
    Enabled(usize),
    /// 启动步骤。调用之前已经登记该步骤的清理义务。
    Start(usize),
    /// 清理步骤。
    Close(usize),
    /// 本轮已结束。
    Done,
}

/// 只保存索引，不持有宿主对象。
#[derive(Default)]
pub struct RuntimePlan {
    owned: Vec<usize>,
    count: usize,
    index: usize,
    starting: bool,
    initialized: bool,
    cleanup: bool,
    enabled: bool,
    done: bool,
}

impl RuntimePlan {
    /// 是否已完成全部启用步骤。
    pub fn isInitialized(&self) -> bool {
        self.initialized
    }
    /// 开始启动或关闭。宿主负责合并并发请求。
    pub fn begin(&mut self, start: bool, count: usize) {
        self.count = count;
        self.index = 0;
        self.enabled = false;
        self.starting = start;
        self.done = start && self.initialized;
        if !self.done {
            self.initialized = false;
        }
        self.cleanup = !start || !self.owned.is_empty();
    }
    /// 取出下一步。必须在调用宿主回调后提交结果。
    pub fn action(&mut self) -> RuntimeAction {
        if self.done {
            return RuntimeAction::Done;
        }
        if self.cleanup {
            if let Some(&index) = self.owned.last() {
                return RuntimeAction::Close(index);
            }
            self.cleanup = false;
        }
        if !self.starting || self.index == self.count {
            self.initialized = self.starting;
            self.done = true;
            return RuntimeAction::Done;
        }
        if self.enabled {
            RuntimeAction::Start(self.index)
        } else {
            RuntimeAction::Enabled(self.index)
        }
    }
    /// success 为回调结果，enabled 只用于启用条件。
    pub fn complete(&mut self, success: bool, enabled: bool) {
        match self.action() {
            RuntimeAction::Done => (),
            RuntimeAction::Close(_) => {
                if success {
                    self.owned.pop();
                } else {
                    self.done = true;
                }
            }
            _ if !success => {
                self.starting = false;
                self.cleanup = true;
            }
            RuntimeAction::Enabled(index) if enabled => {
                self.owned.push(index);
                self.enabled = true;
            }
            _ => {
                self.index += 1;
                self.enabled = false;
            }
        }
    }
}

/// 原生运行时步骤，借用应用提供的启动和释放函数。
pub struct RuntimeStep<'a> {
    /// 启用条件。
    pub enabled: Option<Box<dyn Fn() -> bool + 'a>>,
    /// 启动操作。
    pub start: Box<dyn FnMut() -> HaiResult<()> + 'a>,
    /// 关闭操作。
    pub close: Box<dyn FnMut() -> HaiResult<()> + 'a>,
}

/// 通过 core.module.createRuntime 创建，所有权仅在成功关闭时移除。
pub struct ModuleRuntime<'a> {
    steps: Vec<RuntimeStep<'a>>,
    plan: RuntimePlan,
}
impl Module {
    /// 创建步骤运行时。启动失败时先回滚，释放失败可再次 close。
    pub fn createRuntime<'a>(&self, steps: Vec<RuntimeStep<'a>>) -> ModuleRuntime<'a> {
        ModuleRuntime {
            steps,
            plan: RuntimePlan::default(),
        }
    }
}
impl ModuleRuntime<'_> {
    /// 当前是否已启动。
    pub fn isInitialized(&self) -> bool {
        self.plan.isInitialized()
    }
    /// 按依赖顺序启动。
    pub fn start(&mut self) -> HaiResult<()> {
        self.run(true)
    }
    /// 逆序释放资源。
    pub fn close(&mut self) -> HaiResult<()> {
        self.run(false)
    }
    fn run(&mut self, start: bool) -> HaiResult<()> {
        self.plan.begin(start, self.steps.len());
        let mut failure = None;
        loop {
            let result = match self.plan.action() {
                RuntimeAction::Done => return failure.map_or(Ok(()), Err),
                RuntimeAction::Enabled(i) => Ok(self.steps[i]
                    .enabled
                    .as_ref()
                    .is_none_or(|enabled| enabled())),
                RuntimeAction::Start(i) => (self.steps[i].start)().map(|()| true),
                RuntimeAction::Close(i) => (self.steps[i].close)().map(|()| true),
            };
            self.plan.complete(result.is_ok(), result == Ok(true));
            if let Err(error) = result {
                failure.get_or_insert(error);
            }
        }
    }
}
