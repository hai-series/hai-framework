//! 独立进程验证生产守卫，不修改测试宿主的进程环境。
#![cfg(feature = "memory")]

use hai_cache::{HaiCacheError, MemoryConfig, cache};
use std::{env, process::Command};

#[test]
fn production_rejects_memory() {
    if env::var_os("HAI_TEST_MEMORY_CHILD").is_some() {
        assert_eq!(cache.init(MemoryConfig), Err(HaiCacheError::CONFIG_ERROR));
        return;
    }
    let status = Command::new(env::current_exe().unwrap())
        .env("HAI_TEST_MEMORY_CHILD", "1")
        .env("HAI_CORE_ENV", "production")
        .env_remove("HAI_E2E")
        .env_remove("HAI_E2E_MOCK")
        .status()
        .unwrap();
    assert!(status.success());
}
