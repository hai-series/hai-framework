//! 每个策略、解析器和限流器独占实例，关闭时由宿主回收。输入不进入日志。
use crate::transfer::{read, reply};
use hai_core::{MemoryRateLimitStore, ProxyList, RequestCheck, core};
use serde_json::{Value, json};
use std::cell::RefCell;

thread_local! {
    static CORS: RefCell<Option<hai_core::Cors>> = const { RefCell::new(None) };
    static POLICY: RefCell<Option<RequestCheck>> = const { RefCell::new(None) };
    static PROXIES: RefCell<Option<ProxyList>> = const { RefCell::new(None) };
    static LIMITS: RefCell<MemoryRateLimitStore> = RefCell::new(MemoryRateLimitStore::default());
}
fn invalid(_: serde_json::Error) -> String {
    "Invalid control input".into()
}

fn dispatch(mut a: Value) -> Result<Value, String> {
    let arg = |i: usize| a[i].as_str().unwrap_or_default();
    let access = &core.access;
    Ok(match arg(0) {
        "cors" => {
            CORS.set(Some(access.createCors(
                serde_json::from_value(a[1].take()).map_err(invalid)?,
            )?));
            Value::Null
        }
        "corsPath" => CORS
            .with_borrow(|cors| cors.as_ref().is_some_and(|c| c.matchesPath(arg(1))))
            .into(),
        "preflight" => access.isCorsPreflight(arg(1), arg(2), arg(3)).into(),
        "mergeVary" => access.mergeVary(arg(1), arg(2)).into(),
        "corsCheck" => CORS.with_borrow(|cors| {
            json!(cors.as_ref().and_then(|c| c.check(
                arg(1),
                arg(2),
                arg(3),
                arg(4),
                a[5].as_str(),
                a[6] == true
            )))
        }),
        "clientKey" => access.clientKey(arg(1)).into(),
        "normalizeClientIp" => access.normalizeClientIp(arg(1)).into(),
        "proxies" => {
            let entries: Vec<String> = serde_json::from_value(a[1].take()).map_err(invalid)?;
            PROXIES.set(Some(access.createClientIpResolver(&entries)?));
            Value::Null
        }
        "resolve" => PROXIES.with_borrow(|proxies| {
            proxies
                .as_ref()
                .and_then(|p| p.resolve(arg(1), a[2].as_str(), a[3].as_str()))
                .into()
        }),
        "policy" => {
            let policy =
                access.createRequestCheck(serde_json::from_value(a[1].take()).map_err(invalid)?)?;
            let meta =
                json!({"zones":policy.timezones,"requiresEncryption":policy.requiresEncryption});
            POLICY.set(Some(policy));
            meta
        }
        "check" => {
            let times: Vec<hai_core::LocalMinute> =
                serde_json::from_value(a[4].take()).map_err(invalid)?;
            POLICY.with_borrow(|policy| {
                policy
                    .as_ref()
                    .map(|p| {
                        json!(p.check(
                            a[1].as_str().unwrap_or_default(),
                            a[2].as_str().unwrap_or_default(),
                            a[3].as_str(),
                            &times
                        ))
                    })
                    .ok_or("Missing request policy")
            })?
        }
        "encryption" => POLICY.with_borrow(|policy| {
            policy
                .as_ref()
                .and_then(|p| p.encryption(arg(1), arg(2)))
                .into()
        }),
        "cacheAttempts" => access
            .cacheRateLimitAttempts(arg(1), a[2] == true, a[3] == true)
            .into(),
        "namespace" => access.validNamespace(arg(1)).into(),
        "rateKey" => access.rateLimitKey(arg(1)).into(),
        "policyLimit" => access.policyFileLimit().into(),
        "corsHeaders" => json!(access.corsHeaders()),
        "rateDecision" => {
            let decision = access.rateLimitDecision(
                hai_core::RateLimitEntry {
                    count: a[1].as_i64().ok_or("state")?,
                    resetAt: a[2].as_i64().ok_or("state")?,
                },
                a[3].as_i64().ok_or("state")?,
                a[4].as_i64().ok_or("state")?,
            )?;
            json!({"headers":decision.headers(a[3].as_i64().ok_or("state")?),"limited":decision.retryAfter.is_some()})
        }
        "increment" => {
            let ms = a[2].as_i64().ok_or("window")?;
            let now = a[3].as_i64().ok_or("window")?;
            json!(LIMITS.with_borrow_mut(|store| store.increment(arg(1), ms, now))?)
        }
        "nextWindow" => {
            let old = serde_json::from_value(a[1].take()).map_err(invalid)?;
            json!(access.nextWindow(
                old,
                a[2].as_i64().ok_or("window")?,
                a[3].as_i64().ok_or("window")?
            )?)
        }
        "envKeys" => {
            let keys: Vec<String> = serde_json::from_value(a[2].take()).map_err(invalid)?;
            json!(core.config.environmentKeys(
                a[1]["name"].as_str().ok_or("Invalid name")?,
                a[1].get("value"),
                &keys
            ))
        }
        "resolveEnv" => return crate::environment::resolve(&a),
        "toEnv" => core
            .config
            .toEnv(arg(1), a[2].get("value"), &a[3])
            .map(Value::Object)
            .map_err(|_| "Invalid environment variable name")?,
        "segment" => core.config.segment(arg(1)).into(),
        "envFiles" => json!(core.config.envFiles(arg(1))),
        "configFiles" => json!(core.config.startupFiles(
            serde_json::from_value(a[1].take()).map_err(invalid)?,
            a[2] == true
        )),
        "watchDelay" => json!(core.config.watchDelay(arg(1), a[2].as_str())),
        "declaredKeys" => json!(core.config.declaredKeys(
            serde_json::from_value(a[1].take()).map_err(invalid)?,
            serde_json::from_value(a[2].take()).map_err(invalid)?
        )),
        "envLiterals" => json!(core.config.decodeEnv(arg(1), true)?),
        "mergeEnv" => json!(
            core.config
                .mergeEnv(serde_json::from_value(a[1].take()).map_err(invalid)?)
        ),
        "stringifyEnv" => core
            .config
            .stringifyEnv(
                &serde_json::from_value(a[1].take()).map_err(invalid)?,
                a[2] == true,
            )?
            .into(),
        _ => return Err("Unsupported control operation".into()),
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn control(len: usize) -> bool {
    let result = read(len, |input| {
        serde_json::from_slice(input)
            .map_err(invalid)
            .and_then(dispatch)
    });
    match result {
        Ok(v) => {
            reply(&v);
            true
        }
        Err(message) => {
            reply(&Value::from(message));
            false
        }
    }
}
