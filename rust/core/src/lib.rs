//! hai 的通用结果、标识符和共享状态策略。使用 `core` 对象，无需初始化。
//!
//! ```
//! use hai_core::core;
//! let id = core.id.uuid();
//! assert!(core.id.isValidUUID(&id));
//! assert_eq!(core.ok(42), Ok(42));
//! ```

mod validation;
pub use validation::Validation;
mod policy;
pub use policy::{ErrorOps, I18n, Worker};
mod scheduling;
pub use scheduling::{Async, RetryOptions};
mod array;
pub use array::ArrayOps;
mod config;
#[cfg(feature = "control")]
mod cors;
pub mod http;
#[cfg(feature = "control")]
pub use cors::{Cors, CorsDecision, HttpCorsOptions};
mod id;
mod module;
mod runtime;
mod sanitize;
pub use sanitize::Sanitize;
mod string;
mod time;
mod types;
pub use string::{StringOps, TextOperation};
pub use time::{Time, TimeUnit};

pub use config::Environment;
pub use id::{DEFAULT_LENGTH, Id};
pub use module::{CloseAction, Lifecycle, Module, NotInitializedKit};
pub use runtime::{Core, core};
pub use types::{HaiCommonError, HaiConfigError, HaiError, HaiResult, Locale};

#[cfg(feature = "control")]
mod access;
#[cfg(feature = "control")]
mod dotenv;
#[cfg(feature = "control")]
mod environment;
#[cfg(feature = "control")]
mod rate_limit;
#[cfg(feature = "control")]
pub use access::{Access, AccessDecision, LocalMinute, ProxyList, RequestCheck, RequestPolicy};
#[cfg(feature = "control")]
pub use dotenv::ConfigFile;
#[cfg(feature = "control")]
pub use environment::Config;
#[cfg(feature = "control")]
pub use rate_limit::{MemoryRateLimitStore, RateLimitDecision, RateLimitEntry};
#[cfg(feature = "control")]
mod resolver;
#[cfg(feature = "control")]
pub use resolver::{EnvironmentError, EnvironmentInput};

mod auth;
mod steps;
pub use auth::Auth;
pub use steps::{ModuleRuntime, RuntimeAction, RuntimePlan, RuntimeStep};

#[cfg(all(feature = "native", not(target_arch = "wasm32")))]
mod native;
#[cfg(all(feature = "native", not(target_arch = "wasm32")))]
pub use native::*;
