//! 直接使用 Rust 入口，校验代理、访问策略与配置的边界。
#![cfg(feature = "control")]

use hai_core::{LocalMinute, MemoryRateLimitStore, RateLimitEntry, core};
use serde_json::json;
use std::collections::BTreeMap;

#[test]
fn forwarded_chain_is_trusted_from_right_to_left() {
    let access = &core.access;
    let proxies = access
        .createClientIpResolver(&["10.0.0.0/8".into(), "2001:db8::/32".into()])
        .unwrap();
    assert_eq!(
        proxies.resolve(
            "10.1.2.3",
            Some("192.0.2.1, 203.0.113.8, 2001:db8::2"),
            None
        ),
        Some("203.0.113.8")
    );
    assert_eq!(
        proxies.resolve("192.0.2.1", Some("10.1.2.3"), None),
        Some("192.0.2.1")
    );
    assert_eq!(proxies.resolve("10.1.2.3", Some("bad address"), None), None);
    assert_eq!(
        proxies.resolve("::ffff:10.1.2.3", None, Some("192.0.2.1")),
        Some("192.0.2.1")
    );
    assert_eq!(access.clientKey("::ffff:c000:201"), "192.0.2.1");
    assert_eq!(access.clientKey("2001:db8:0::1"), "2001:db8::1");
    assert!(
        access
            .createClientIpResolver(&["10.0.0.1/33".into()])
            .is_err()
    );
}

#[test]
fn nested_policy_handles_week_wrap_and_conflicting_modes() {
    let mut policy = json!({
        "global":{"denyIps":["192.0.2.0/24"]},
        "rules":[{"id":"night","methods":["GET"], "paths":["/tasks/**"],"encryption":"required",
          "windows":[{"days":[7],"start":"23:00","end":"01:00"}]}]
    });
    let check = core
        .access
        .createRequestCheck(serde_json::from_value(policy.clone()).unwrap())
        .unwrap();
    let minute = |time: &str| {
        [LocalMinute {
            day: 1,
            time: time.into(),
        }]
    };
    let request = |ip: &str, time: &str| check.check("/tasks/a", "GET", Some(ip), &minute(time));
    assert!(request("10.0.0.1", "00:59").allowed);
    assert_eq!(request("192.0.2.7", "00:59").reason, Some("address"));
    assert_eq!(request("10.0.0.1", "01:00").ruleId, Some("night"));
    assert_eq!(check.encryption("/tasks/a", "POST"), None);
    assert_eq!(check.encryption("/tasks/a", "GET"), Some("required"));
    assert_eq!(check.encryption("/tasks2", "GET"), None);
    policy["rules"]
        .as_array_mut()
        .unwrap()
        .push(json!({"id":"day","paths":["/tasks/a"],"encryption":"disabled"}));
    assert!(
        core.access
            .createRequestCheck(serde_json::from_value(policy).unwrap())
            .is_err()
    );
}

#[test]
fn rate_limit_decision_includes_the_last_allowed_request() {
    let access = &core.access;
    let decide = |count, reset_at| {
        access.rateLimitDecision(
            RateLimitEntry {
                count,
                resetAt: reset_at,
            },
            2,
            1000,
        )
    };
    assert_eq!(decide(2, 2001).unwrap().retryAfter, None);
    assert_eq!(decide(2, 2001).unwrap().remaining, 0);
    assert_eq!(decide(3, 2001).unwrap().retryAfter, Some(2));
    assert_eq!(decide(3, 999).unwrap().retryAfter, Some(1));
    assert_eq!(decide(1, -1).unwrap().reset, 0);
    assert!(decide(0, 2001).is_err());
    assert!(decide(1, i64::MAX).is_err());
    assert_eq!(access.cacheRateLimitAttempts("memory", true, true), 0);
    assert_eq!(access.cacheRateLimitAttempts("redis", false, true), 64);
}

#[test]
fn fixed_window_expires_at_deadline_and_handles_corrupt_state() {
    let mut store = MemoryRateLimitStore::default();
    assert!(store.increment("a", 0, 100).is_err());
    assert_eq!(store.increment("a", 10, 100).unwrap().resetAt, 110);
    assert_eq!(store.increment("a", 10, 109).unwrap().count, 2);
    assert_eq!(store.increment("b", 10, 109).unwrap().count, 1);
    assert_eq!(store.increment("a", 10, 110).unwrap().count, 1);
    assert!(
        core.access
            .nextWindow(
                Some(RateLimitEntry {
                    count: 0,
                    resetAt: 100
                }),
                10,
                95
            )
            .is_err()
    );
    assert!(core.access.nextWindow(None, 10, i64::MAX).is_err());
}

#[test]
fn parent_replacement_and_escaping_are_stable() {
    let layer = |name: &str, value: &str| BTreeMap::from([(name.into(), value.into())]);
    let merged = core
        .config
        .mergeEnv(vec![layer("HAI_X_Y", "child"), layer("HAI_X", "parent")]);
    assert_eq!(merged, layer("HAI_X", "parent"));
    assert_eq!(core.config.segment("_api.-server_"), "API_SERVER");
    assert_eq!(
        core.config.stringifyEnv(&merged, false).unwrap(),
        "HAI_X='parent'\n"
    );
    assert!(core.config.stringifyEnv(&layer("A B", "x"), false).is_err());
    assert!(
        core.config
            .stringifyEnv(&layer("X", "'$"), true)
            .unwrap()
            .contains("$$")
    );
}

#[test]
fn cors_validates_headers_and_path_boundaries() {
    use hai_core::HttpCorsOptions;
    assert!(
        core.access
            .createCors(HttpCorsOptions {
                credentials: true,
                ..Default::default()
            })
            .is_err()
    );
    let cors = core
        .access
        .createCors(HttpCorsOptions {
            credentials: true,
            origin: vec!["https://portal.example".into()],
            paths: Some(vec!["/api".into()]),
            ..Default::default()
        })
        .unwrap();
    assert!(
        cors.check("/api2", "GET", "https://portal.example", "", None, false)
            .is_none()
    );
    let decision = cors
        .check(
            "/api/v1",
            "OPTIONS",
            "https://portal.example",
            "GET",
            Some("X-Custom"),
            false,
        )
        .unwrap();
    assert!(decision.preflight);
    assert_eq!(decision.headers["Access-Control-Allow-Headers"], "X-Custom");
    let denied = cors
        .check("/api", "GET", "https://other.example", "", None, false)
        .unwrap();
    assert!(!denied.headers.contains_key("Access-Control-Allow-Origin"));
    assert_eq!(
        core.access.mergeVary("Accept, origin", "Origin"),
        "Accept, Origin"
    );
}

#[test]
fn config_resolution_scopes_environment_values_and_checks_array_bounds() {
    use hai_core::{EnvironmentError, EnvironmentInput};
    let schema = json!({"type":"object","properties":{
        "port":{"type":"number"},"label":{"type":"string"},
        "extra":{"$ref":"#/$defs/optional"}
    },"$defs":{"optional":{"properties":{"enabled":{"type":"boolean"}}}}});
    let value = json!({"port":"${PORT:8080}","label":"${LABEL}","items":["one"]});
    let env = json!({"HAI_APP_EXTRA_ENABLED":"true","LABEL":"003","OTHER":"unused"});
    let env = env.as_object().unwrap();
    let keys = core.config.environmentKeys(
        "app",
        Some(&value),
        &env.keys().cloned().collect::<Vec<_>>(),
    );
    assert!(keys.contains("LABEL"));
    assert!(keys.contains("PORT"));
    assert!(!keys.contains("OTHER"));
    let run = |environment| {
        core.config.resolve(
            EnvironmentInput {
                name: "app",
                value: Some(&value),
                schema: &schema,
                environment,
                missing_empty: false,
            },
            |text| serde_json::from_str(text).unwrap_or_else(|_| text.into()),
        )
    };
    let parsed = run(env).unwrap().unwrap();
    assert_eq!(
        parsed,
        json!({"label":"003","port":8080,"extra":{"enabled":true},"items":["one"]})
    );
    assert_eq!(
        core.config
            .toEnv("HAI_APP", Some(&parsed), &schema)
            .unwrap()["HAI_APP_EXTRA_ENABLED"],
        "true"
    );
    let mut invalid = env.clone();
    invalid.insert("HAI_APP_ITEMS_01".into(), "wrong".into());
    assert_eq!(
        run(&invalid),
        Err(EnvironmentError::Invalid("HAI_APP_ITEMS_01".into()))
    );
    assert_eq!(
        run(&Default::default()),
        Err(EnvironmentError::Missing("LABEL".into()))
    );
}

#[test]
fn startup_config_carries_logging_and_watch_policy() {
    let config = core.config;
    let files = || {
        vec![
            "example.yaml".to_owned(),
            "_core.yml".to_owned(),
            "other.txt".to_owned(),
        ]
    };
    let plan = config.startupFiles(files(), false);
    assert_eq!(plan.len(), 2);
    assert!(plan[0].configureLogger && plan[0].coreSchema);
    assert!(!plan[1].configureLogger && !plan[1].coreSchema);
    assert!(!config.startupFiles(files(), true)[0].configureLogger);
    assert_eq!(config.watchDelay("file", Some("other")), None);
    assert_eq!(config.watchDelay("file", None), Some(100));
    assert_eq!(config.watchDelay("file", Some("file")), Some(100));
}
