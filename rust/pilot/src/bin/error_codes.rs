//! 独立输出原生错误定义。测试逐项核对发布包，不把对照数据打进应用或性能示例。
use hai_cache::HaiCacheError;
use hai_core::{HaiCommonError, HaiConfigError};
use hai_reldb::HaiReldbError;
use serde_json::json;

macro_rules! codes {
    ($group:ident, $($name:ident),+ $(,)?) => {{
        let mut entries = serde_json::Map::new();
        $(
            let def = $group::$name;
            entries.insert(stringify!($name).into(), json!([def.code, def.httpStatus]));
        )+
        entries
    }};
}

fn main() {
    let report = json!({
        "HaiCommonError": codes!(
            HaiCommonError,
            NOT_INITIALIZED,
            INIT_FAILED,
            INIT_IN_PROGRESS,
            UNAUTHORIZED,
            FORBIDDEN,
            TOKEN_EXPIRED,
            TOKEN_INVALID,
            REQUEST_ACCESS_DENIED,
            VALIDATION_ERROR,
            INVALID_REQUEST,
            PARAMETER_MISSING,
            RATE_LIMIT_EXCEEDED,
            NOT_FOUND,
            ALREADY_EXISTS,
            CONFLICT,
            API_ERROR,
            NETWORK_ERROR,
            TIMEOUT,
            SERVICE_UNAVAILABLE,
            INTERNAL_ERROR,
            DATABASE_ERROR,
            UNKNOWN_ERROR,
        ),
        "HaiConfigError": codes!(
            HaiConfigError,
            CONFIG_FILE_NOT_FOUND,
            CONFIG_PARSE_ERROR,
            CONFIG_VALIDATION_ERROR,
            CONFIG_ENV_VAR_MISSING,
            CONFIG_NOT_LOADED,
        ),
        "HaiReldbError": codes!(
            HaiReldbError,
            CONNECTION_FAILED,
            QUERY_FAILED,
            CONSTRAINT_VIOLATION,
            TRANSACTION_FAILED,
            RECORD_NOT_FOUND,
            DUPLICATE_ENTRY,
            DEADLOCK,
            TIMEOUT,
            NOT_INITIALIZED,
            POOL_EXHAUSTED,
            UNSUPPORTED_TYPE,
            CONFIG_ERROR,
            DDL_FAILED,
        ),
        "HaiCacheError": codes!(
            HaiCacheError,
            CONNECTION_FAILED,
            OPERATION_FAILED,
            SERIALIZATION_FAILED,
            DESERIALIZATION_FAILED,
            KEY_NOT_FOUND,
            TIMEOUT,
            NOT_INITIALIZED,
            UNSUPPORTED_TYPE,
            CONFIG_ERROR,
            INVALID_SCAN,
            SCAN_TOPOLOGY_CHANGED,
            CROSS_SLOT,
            INVALID_SET_OPTIONS,
        ),
    });
    println!("{report}");
}
