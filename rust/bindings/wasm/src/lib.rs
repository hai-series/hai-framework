//! 同步 WASM 桥接。按模块分别链接，浏览器不会携带数据库和缓存后端。
//! 导出名称是内部 ABI，所有数据都经安全切片借用，不解引用外部指针。
#![deny(unsafe_op_in_unsafe_fn)]

#[cfg(feature = "cache")]
mod cache;
#[cfg(feature = "core")]
mod core;
#[cfg(feature = "reldb")]
mod reldb;

#[cfg(any(feature = "core", feature = "reldb", feature = "cache"))]
mod buffer;

#[unsafe(no_mangle)]
pub extern "C" fn abi() -> u32 {
    1
}

#[cfg(feature = "memory")]
mod memory;
#[cfg(feature = "sql")]
mod sql;
#[cfg(any(feature = "memory", feature = "sql", feature = "control"))]
mod transfer;

#[cfg(feature = "text")]
mod array;
#[cfg(feature = "text")]
mod scheduling;
#[cfg(feature = "text")]
mod text;

#[cfg(feature = "control")]
mod control;

#[cfg(any(feature = "cache", feature = "reldb"))]
mod lifecycle;

#[cfg(feature = "control")]
mod environment;

#[cfg(feature = "text")]
mod steps;
