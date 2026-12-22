//! 生产配置测试使用独立进程，避免并发修改测试宿主环境。
#![cfg(feature = "sqlite")]

use hai_reldb::{HaiReldbError, SqliteConfig, reldb};
use std::{env, process::Command};

#[test]
fn production_rejects_sqlite() {
    if env::var_os("HAI_TEST_SQLITE_CHILD").is_some() {
        assert_eq!(
            reldb.init(SqliteConfig::new(":memory:")),
            Err(HaiReldbError::CONFIG_ERROR)
        );
        return;
    }
    let status = Command::new(env::current_exe().unwrap())
        .env("HAI_TEST_SQLITE_CHILD", "1")
        .env("NODE_ENV", "production")
        .env_remove("HAI_E2E")
        .env_remove("HAI_E2E_MOCK")
        .status()
        .unwrap();
    assert!(status.success());
}
