//! 从公开入口验证两端共用的 ID、错误和环境判定。

use hai_core::{Environment, HaiError, Locale, core};

#[test]
fn results_keep_business_errors_and_locales() {
    assert_eq!(core.ok(42), Ok(42));
    let error = HaiError::new("example:order:001", 409, "冲突", "Conflict", "競合");
    assert_eq!(core.err::<()>(error), Err(error));
    assert_eq!(error.localized(Locale::ZhCn), "冲突");
    assert_eq!(error.localized(Locale::EnUs), "Conflict");
    assert_eq!(error.localized(Locale::JaJp), "競合");
}

#[test]
fn id_formats_and_validation() {
    let id = core.id.generate(None);
    assert!(core.id.isValidNanoId(&id, None));
    assert_eq!(id.len(), 21);
    assert_eq!(core.id.short().len(), 10);
    assert!(core.id.withPrefix("工单-", 3).starts_with("工单-"));
    assert!(core.id.trace().starts_with("trace-"));
    assert!(core.id.request().starts_with("req-"));
    for (value, length, ok) in [
        ("X_-9", 4, true),
        ("", 0, true),
        ("+/", 2, false),
        ("甲", 3, false),
        ("abc", 2, false),
    ] {
        assert_eq!(core.id.isValidNanoId(value, length), ok);
    }
    for _ in 0..64 {
        let uuid = core.id.uuid();
        assert!(core.id.isValidUUID(&uuid));
        assert!(core.id.isValidUUID(uuid.to_uppercase()));
    }
    for bad in [
        "",
        "123e4567-e89b-12d3-a456-426614174000",
        "123e4567-e89b-42d3-c456-426614174000",
        "123e4567-e89b-42d3-a456-42661417400g",
    ] {
        assert!(!core.id.isValidUUID(bad));
    }
}

#[test]
fn shared_state_requires_an_explicit_test_marker() {
    let mut env = Environment::default();
    assert!(!core.module.requiresSharedState(&env));
    env.NODE_ENV = Some("production".into());
    assert!(core.module.requiresSharedState(&env));
    env.NODE_ENV = Some("test".into());
    env.HAI_CORE_ENV = Some("production".into());
    env.HAI_E2E = Some("true".into());
    assert!(core.module.requiresSharedState(&env));
    env.HAI_E2E = Some("1".into());
    assert!(!core.module.requiresSharedState(&env));
    env.HAI_E2E = None;
    env.HAI_E2E_MOCK = Some("1".into());
    assert!(!core.module.requiresSharedState(&env));
}

#[test]
fn strings_and_dates_match_javascript_units() {
    use hai_core::TimeUnit;
    assert_eq!(core.string.capitalize("hello"), "Hello");
    assert_eq!(core.string.kebabCase("firstName"), "first-name");
    assert_eq!(core.string.truncate("🦀test", 2, "..."), "🦀...");
    assert_eq!(core.string.trim("\u{feff}用户\u{a0}"), "用户");
    assert_eq!(core.string.padStart("x", 4, "ab"), "abax");
    assert_eq!(
        core.time
            .formatDate([2026, 12, 1, 2, 3, 4], "YYYY-MM-DD HH:mm:ss"),
        "2026-12-01 02:03:04"
    );
    assert_eq!(core.time.timeAgo(59_999.), (TimeUnit::Second, 59.));
    assert_eq!(core.time.timeAgo(60_000.), (TimeUnit::Minute, 1.));
}

#[test]
fn close_waits_for_init_and_retains_exclusive_ownership() {
    use hai_core::{CloseAction, Lifecycle};
    let mut state = Lifecycle::default();
    assert!(state.begin_init());
    assert!(!state.begin_init());
    assert_eq!(state.begin_close(), CloseAction::Wait);
    assert_eq!(state.begin_close(), CloseAction::Join);
    state.finish_init();
    assert!(!state.begin_init());
    assert_eq!(state.begin_close(), CloseAction::Join);
    state.finish_close();
    assert_eq!(state.begin_close(), CloseAction::Start);
    state.finish_close();
    assert!(state.begin_init());
}

#[test]
fn arrays_preserve_order_and_duplicate_members() {
    let values = [3, 1, 3, 2];
    assert_eq!(core.array.unique(&values), [3, 1, 2]);
    assert_eq!(
        core.array.groupBy(&values, |n| n % 2),
        [(1, vec![3, 1, 3]), (0, vec![2])]
    );
    assert_eq!(core.array.intersection(&values, &[3, 2]), [3, 3, 2]);
    assert_eq!(core.array.difference(&values, &[2]), [3, 1, 3]);
    assert_eq!(core.array.chunk(&values, 3), [&values[..3], &values[3..]]);
    assert_eq!(core.array.compact(&[None, Some(false)]), [false]);
    let mut shuffled = core.array.shuffle(&values);
    shuffled.sort();
    assert_eq!(shuffled, [1, 2, 3, 3]);
    assert!(core.sanitize.isSensitiveKey("signedAccessKeyId"));
    assert!(!core.sanitize.isSensitiveKey("statusCode"));
    assert!(core.sanitize.protectedKey("toJSON", true));
}

#[test]
fn runtime_retries_cleanup_before_starting_new_dependencies() {
    use hai_core::RuntimeStep;
    use std::cell::RefCell;
    let sequence = RefCell::new(Vec::new());
    let error = HaiError::new("test", 500, "测试", "Test", "テスト");
    let mut attempt = 0;
    let mut runtime = core.module.createRuntime(vec![
        RuntimeStep {
            enabled: None,
            start: Box::new(|| {
                sequence.borrow_mut().push(1);
                Ok(())
            }),
            close: Box::new(|| {
                sequence.borrow_mut().push(-1);
                Ok(())
            }),
        },
        RuntimeStep {
            enabled: Some(Box::new(|| true)),
            start: Box::new(|| {
                sequence.borrow_mut().push(2);
                Err(error)
            }),
            close: Box::new(|| {
                attempt += 1;
                sequence.borrow_mut().push(-2);
                if attempt == 1 { Err(error) } else { Ok(()) }
            }),
        },
    ]);
    assert_eq!(runtime.start(), Err(error));
    assert!(!runtime.isInitialized());
    assert_eq!(*sequence.borrow(), [1, 2, -2]);
    runtime.close().unwrap();
    assert_eq!(*sequence.borrow(), [1, 2, -2, -2, -1]);
    runtime.close().unwrap();
    assert_eq!(sequence.borrow().len(), 5);
}

#[test]
fn namespaces_and_anonymous_sessions_are_bounded() {
    assert!(core.auth.matchPermission("admin:read", &["admin:*"]));
    assert!(
        !core
            .auth
            .matchPermission("administrator:read", &["admin:*"])
    );
    assert!(core.auth.matchPermission("🦀:read", &["🦀:*"]));
    assert_eq!(core.auth.verificationStatus(401.), None);
    assert_eq!(core.auth.verificationStatus(503.), Some(503));
    assert_eq!(core.auth.verificationStatus(f64::NAN), Some(500));
}

#[test]
fn log_structure_limits_apply_before_json_decoding() {
    let accepts = |input: &str, depth| {
        core.sanitize
            .logJson(&input.encode_utf16().collect::<Vec<_>>(), depth)
    };
    assert!(accepts(r#" {"text":"\"[[[}","items":[1]} "#, 3));
    assert!(!accepts("[]", 4));
    assert!(accepts(&format!("{}{}", "[".repeat(32), "]".repeat(32)), 0));
    assert!(!accepts(
        &format!("{}{}", "[".repeat(33), "]".repeat(33)),
        0
    ));
    assert!(!accepts(&format!("[\"{}\"]", "文".repeat(65533)), 0));
    assert_eq!(core.sanitize.secretOrder(&[3, 0, 8, 3]), [2, 0, 3]);
    assert!(core.sanitize.maskedCredential("password=[REDACTED"));
}
