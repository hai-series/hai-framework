//! 原生接口从公开 core 入口调用，不访问内部状态。
#![cfg(feature = "native")]
use hai_core::{
    ConfigSchema, CoreOptions, HaiCommonError, HaiConfigError as Error, HaiResult,
    WorkerPoolOptions, core,
};
use serde_json::{Value, json};
use std::{
    fs,
    sync::{Arc, mpsc},
    time::Duration,
};

#[test]
fn environment_layers_and_loader() -> HaiResult<()> {
    let dir = std::env::temp_dir().join(core.id.uuid());
    fs::create_dir(&dir).unwrap();
    let config = core.config;
    let input = std::collections::BTreeMap::from([
        ("EXAMPLE".to_owned(), "mixed '\r\n双引号\"".to_string()),
        ("OTHER".to_owned(), "a\nOTHER=two".into()),
    ]);
    assert_eq!(
        config
            .parseEnv(&config.stringifyEnv(&input, false).unwrap())
            .unwrap(),
        input
    );
    assert!(config.parseEnv("KEY=1\n export KEY=2").is_err());
    assert!(config.parseEnv("KEY=\"\\x\" # hai:json").is_err());
    fs::write(dir.join(".env"), "PILOT_ENV_TEST=first").unwrap();
    fs::write(dir.join(".env.dev.local"), "PILOT_ENV_TEST=last").unwrap();
    assert_eq!(
        config.loadEnvFiles("development", &dir)?["PILOT_ENV_TEST"],
        "last"
    );
    assert_eq!(
        config.loadEnvFiles("../", &dir),
        Err(Error::CONFIG_VALIDATION_ERROR)
    );
    let path = dir.join("_pilot-test.yml");
    fs::write(&path, "value: 21").unwrap();
    let result = core.init(CoreOptions {
        configDir: Some(dir.clone()),
        ..Default::default()
    })?;
    let name = "pilot-test";
    assert_eq!(result[name], Ok(json!({"value":21})));
    assert!(config.keys().iter().any(|key| key == name));
    let schema = ConfigSchema {
        shape: json!({}),
        parse: Arc::new(|source| {
            Ok(json!({"value":source["value"].as_u64().ok_or(Error::CONFIG_VALIDATION_ERROR)?*2}))
        }),
    };
    assert_eq!(config.validate(name, schema.clone())?["value"], 42);
    assert_eq!(config.validate(name, schema)?["value"], 42);
    fs::write(&path, "value: [").unwrap();
    assert_eq!(config.reload(name), Err(Error::CONFIG_PARSE_ERROR));
    assert_eq!(config.getOrThrow(name)?["value"], 42);
    let (tx, rx) = mpsc::channel();
    let cancel = config.watch(name, move |v| {
        let _ = tx.send(v);
    })?;
    assert!(config.isWatching(name));
    fs::write(&path, "value: 113").unwrap();
    assert_eq!(
        rx.recv_timeout(Duration::from_secs(3)).unwrap()?["value"],
        226
    );
    cancel();
    assert!(!config.isWatching(name));
    config.clear(Some(name));
    assert_eq!(config.getOrThrow(name), Err(Error::CONFIG_NOT_LOADED));
    fs::remove_dir_all(dir).unwrap();
    Ok(())
}
#[test]
fn diagnostics_scope_and_redaction() {
    let text=core.sanitize.sanitizeText("Authorization: Bearer mock-credential https://user:password@host/?token=foo&ok=yes#secret=bar",&["abc"]);
    for hidden in ["mock-credential", "user", "password", "foo", "bar"] {
        assert!(!text.contains(hidden), "{text}")
    }
    assert!(text.contains("ok=yes"));
    let (tx, rx) = mpsc::channel();
    core.logger.configure(&json!({"redact":["items[*].raw"]}));
    let cancel = core.logger.observe(move |v| {
        let _ = tx.send(v.clone());
    });
    let locale = core.i18n.getGlobalLocale();
    core.i18n.runWithLocale("ja", || {
        core.context.run(&json!({"requestId":"test.trace"}), || {
            let mut error = Value::from(HaiCommonError::INTERNAL_ERROR);
            error["message"] = "internal details".into();
            error["publicExt"] = json!({"password":"hidden"});
            let public = core.error.toPublic(&error, None, None);
            assert_eq!(public["traceId"], "test.trace");
            assert!(!public.to_string().contains("internal details"));
            assert!(!public.to_string().contains("hidden"));
            assert_eq!(core.i18n.getGlobalLocale(), "ja-JP");
            core.logger.child(&json!({"app":"pilot"})).info(
                "ready",
                &json!({"nested":"{\"secret\":\"hidden\"}", "items":[{"raw":"hidden"}]}),
            );
        })
    });
    cancel();
    let log = rx.recv_timeout(Duration::from_secs(1)).unwrap();
    assert_eq!(log["context"]["traceId"], "test.trace");
    assert!(!log.to_string().contains("hidden"));
    assert_eq!(log["context"]["items"][0]["raw"], "[REDACTED]");
    assert_eq!(core.i18n.getGlobalLocale(), locale);
    assert_eq!(core.context.get(), json!({}));
    let defs = core
        .error
        .buildHaiErrorsDef("demo", &json!({"INPUT":"002:422"}), None);
    let error = core.error.buildHaiErrorInst(
        &defs["INPUT"],
        "bad",
        Some(json!([{"field":"k","message":"token=hidden","value":"x"}])),
        None,
    );
    let public = core.error.toPublic(&error, Some("\n"), None);
    assert_eq!(public["code"], "hai:demo:002");
    assert!(!public.to_string().contains("hidden"));
    assert!(public["cause"][0].get("value").is_none());
    assert!(core.id.isValidUUID(public["traceId"].as_str().unwrap()));
}
#[test]
fn validation_calendar_objects() {
    let data = json!({"issues":[{"path":["items",2],"message":"Too small: string","code":"too_small","origin":"string","minimum":0},{"path":[],"message":"custom"}]});
    let errors = core
        .zodValidation
        .mapZodErrorToFormErrors(&data, |k, v| format!("{k}:{}", v["min"].as_str().unwrap()));
    assert_eq!(errors,json!([{"field":"items.2","message":"validationStringMin:0"},{"field":"_","message":"custom"}]).as_array().unwrap().clone());
    let obj = core.object.deepMerge(&[
        json!({"user":{"id":1,"prototype":"blocked"}}),
        json!({"user":{"name":"test"}}),
    ]);
    assert_eq!(obj, json!({"user":{"id":1,"name":"test"}}));
    assert!(core.typeUtils.isObject(&obj));
    assert_eq!(obj, core.object.fromEntries(core.object.entries(&obj)));
    let date = core.time.parseDate("2024-02-29 09:00:00").unwrap();
    assert_eq!(
        core.time.endOfDay(date).unwrap().timestamp_millis()
            - core.time.startOfDay(date).unwrap().timestamp_millis(),
        86399999
    );
    assert_eq!(core.time.addDays(date, 1), core.time.addHours(date, 24));
    assert!(!core.time.isValidDate("2025-02-29"));
}
#[test]
fn bounded_workers_and_timeout() -> HaiResult<()> {
    let (tx, rx) = mpsc::channel();
    let gate = Arc::new(std::sync::Barrier::new(2));
    let gate2 = gate.clone();
    let pool = core.worker.createPool(
        move |n: i32| {
            tx.send(()).unwrap();
            gate2.wait();
            Ok(n * 2)
        },
        WorkerPoolOptions {
            maxWorkers: 1,
            maxQueuedJobs: 0,
            idleTimeoutMs: Some(30),
        },
    )?;
    let first = pool.submit(21)?;
    rx.recv_timeout(Duration::from_secs(1)).unwrap();
    assert_eq!(pool.run(2), Err(HaiCommonError::RATE_LIMIT_EXCEEDED));
    gate.wait();
    assert_eq!(first.recv().unwrap()?, 42);
    pool.close();
    assert_eq!(pool.run(1), Err(HaiCommonError::SERVICE_UNAVAILABLE));
    assert_eq!(
        core.r#async.parallel(&[3, 2, 1], |n, _| Ok(n * 2), 2)?,
        vec![6, 4, 2]
    );
    assert_eq!(
        core.r#async.withTimeout(
            || {
                core.r#async.delay(50);
                Ok(1)
            },
            1
        ),
        Err(HaiCommonError::TIMEOUT)
    );
    let (tx, rx) = mpsc::channel();
    let send = core.r#async.debounce(
        move |n| {
            let _ = tx.send(n);
        },
        25,
    )?;
    send(1);
    send(2);
    assert_eq!(rx.recv_timeout(Duration::from_secs(2)).unwrap(), 2);
    Ok(())
}

#[test]
fn policies_and_windows() -> HaiResult<()> {
    let path = std::env::temp_dir().join(core.id.uuid());
    fs::write(&path, "global:\n  denyIps: ['192.0.2.0/24']\n").unwrap();
    let policy = core.access.loadPolicy(&path)?;
    let check = core.access.createRequestCheck(policy).unwrap();
    assert!(!check.handleRequest("/", "GET", Some("192.0.2.1"))?.allowed);
    fs::write(&path, "rules: &a []\nglobal: *a\n").unwrap();
    assert!(core.access.loadPolicy(&path).is_err());
    for invalid in [
        "global:\n  denyIps: ['192.0.2.0/24']\n  denyIps: []\n",
        "global:\n  timezone: Invalid/Zone\n",
        "rules:\n  - paths: ['/orders']\n",
        "rules:\n  - id: empty\n    paths: ['']\n",
    ] {
        fs::write(&path, invalid).unwrap();
        assert!(core.access.loadPolicy(&path).is_err(), "{invalid}");
    }
    fs::remove_file(path).unwrap();
    assert!(
        core.access
            .createConditionCheck(json!({"windows":[{"days":[8],"start":"10:00","end":"11:00"}]}))
            .is_err()
    );
    let mut limiter = core.access.createRateLimiter(
        core.access.createMemoryRateLimitStore().unwrap(),
        60_000,
        1,
    )?;
    let first = limiter.handleRequest("192.0.2.1")?;
    let second = limiter.handleRequest("192.0.2.1")?;
    assert_eq!(first.remaining, 0);
    assert!(first.retryAfter.is_none());
    assert_eq!(first.reset, second.reset);
    assert!(second.headers(1).contains_key("Retry-After"));
    Ok(())
}

#[test]
fn dedicated_worker_preserves_state_and_message_context() -> HaiResult<()> {
    let mut total = 0;
    let mut worker = core.worker.start(move |n: i32| {
        total += n;
        Ok((total, core.context.get()["traceId"].clone()))
    })?;
    let (tx, rx) = mpsc::channel();
    let unsubscribe = worker.onMessage(move |result| tx.send(result.clone()).unwrap());
    core.context
        .run(&json!({"traceId":"thread-42"}), || worker.postMessage(42))?;
    assert_eq!(
        rx.recv_timeout(Duration::from_secs(2)).unwrap(),
        (42, json!("thread-42"))
    );
    worker.postMessage(1)?;
    assert_eq!(
        rx.recv_timeout(Duration::from_secs(2)).unwrap(),
        (43, Value::Null)
    );
    unsubscribe();
    assert!(rx.recv_timeout(Duration::from_secs(2)).is_err());
    worker.terminate()?;
    worker.terminate()?;
    assert!(worker.exited());
    assert_eq!(
        worker.postMessage(0),
        Err(HaiCommonError::SERVICE_UNAVAILABLE)
    );
    Ok(())
}

#[test]
fn failing_worker_keeps_its_original_error() -> HaiResult<()> {
    let (tx, rx) = mpsc::channel();
    let mut worker = core.worker.start(move |(): ()| {
        tx.send(()).unwrap();
        Err::<(), _>(HaiCommonError::VALIDATION_ERROR)
    })?;
    worker.postMessage(())?;
    rx.recv_timeout(Duration::from_secs(2)).unwrap();
    assert_eq!(worker.terminate(), Err(HaiCommonError::VALIDATION_ERROR));
    assert_eq!(worker.terminate(), Err(HaiCommonError::VALIDATION_ERROR));
    Ok(())
}

#[test]
fn parallel_joins_all_tasks_and_propagates_context() -> HaiResult<()> {
    let traces = core.context.run(&json!({"traceId":"parallel-42"}), || {
        core.r#async
            .parallel(&[1, 2], |_, _| Ok(core.context.get()["traceId"].clone()), 2)
    })?;
    assert_eq!(traces, [json!("parallel-42"), json!("parallel-42")]);
    let wait = std::sync::Barrier::new(2);
    let result = core.r#async.parallel(
        &[1, 2],
        |_, _| -> HaiResult<()> {
            wait.wait();
            panic!("Test worker failed")
        },
        2,
    );
    assert_eq!(result, Err(HaiCommonError::SERVICE_UNAVAILABLE));
    Ok(())
}
