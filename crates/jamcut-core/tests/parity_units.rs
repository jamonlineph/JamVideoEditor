//! The Rust units module must give the same answers as `packages/core/src/units.ts`.
//! The expected values are recorded from the TypeScript code by `scripts/parity/units.mjs`.
//!
//! Arithmetic results must match exactly. Results that go through `log10` or `pow` may differ in
//! the last bit between maths libraries (V8, glibc, MSVC, Apple, Bionic, WebAssembly), so those
//! are compared within a relative 1e-14.

use jamcut_core::units;
use serde_json::Value;

const FIXTURE: &str = include_str!("fixtures/units.json");

fn fixture() -> Value {
    serde_json::from_str(FIXTURE).expect("units.json is valid JSON")
}

/// A number from the fixture; infinities are stored as strings.
fn num(v: &Value) -> f64 {
    match v {
        Value::Number(n) => n.as_f64().expect("a finite number"),
        Value::String(s) if s == "Infinity" => f64::INFINITY,
        Value::String(s) if s == "-Infinity" => f64::NEG_INFINITY,
        other => panic!("not a number: {other}"),
    }
}

fn cases<'a>(fx: &'a Value, name: &str) -> &'a Vec<Value> {
    let list = fx[name].as_array().unwrap_or_else(|| panic!("fixture has no {name}"));
    assert!(!list.is_empty(), "{name} has no cases");
    list
}

/// Equal, treating -0 and 0 as equal (JSON cannot record the sign of zero).
fn same(actual: f64, expected: f64) -> bool {
    actual == expected
}

fn near(actual: f64, expected: f64) -> bool {
    if actual.is_infinite() || expected.is_infinite() {
        return actual == expected;
    }
    (actual - expected).abs() <= 1e-14 * expected.abs().max(1e-300)
}

#[test]
fn rates_match_typescript() {
    let fx = fixture();
    for c in cases(&fx, "exactFps") {
        let fps = num(&c[0]);
        assert!(same(units::exact_fps(fps), num(&c[1])), "exact_fps({fps})");
    }
    for c in cases(&fx, "fpsRational") {
        let fps = num(&c[0]);
        assert_eq!(units::fps_rational(fps), c[1].as_str().unwrap(), "fps_rational({fps})");
    }
    for c in cases(&fx, "isDropFrame") {
        let fps = num(&c[0]);
        assert_eq!(
            units::is_drop_frame(fps),
            c[1].as_bool().unwrap(),
            "is_drop_frame({fps})"
        );
    }
    for c in cases(&fx, "frameDuration") {
        let fps = num(&c[0]);
        assert!(same(units::frame_duration(fps), num(&c[1])), "frame_duration({fps})");
    }
}

#[test]
fn timecode_matches_typescript() {
    let fx = fixture();
    for c in cases(&fx, "formatTimecode") {
        let (s, fps) = (num(&c[0]), num(&c[1]));
        assert_eq!(
            units::format_timecode(s, fps),
            c[2].as_str().unwrap(),
            "format_timecode({s}, {fps})"
        );
    }
}

#[test]
fn frames_match_typescript() {
    let fx = fixture();
    type TimeFn = fn(f64, f64) -> f64;
    let checks: [(&str, TimeFn); 4] = [
        ("toFrame", units::to_frame),
        ("snapProjectFrame", units::snap_project_frame),
        ("sourceFrameCeil", units::source_frame_ceil),
        ("frameToSeconds", units::frame_to_seconds),
    ];
    for (name, f) in checks {
        for c in cases(&fx, name) {
            let (a, fps, expected) = (num(&c[0]), num(&c[1]), num(&c[2]));
            let actual = f(a, fps);
            assert!(
                same(actual, expected),
                "{name}({a}, {fps}) = {actual}, TypeScript gives {expected}"
            );
        }
    }
    for c in cases(&fx, "cleanTime") {
        let (t, expected) = (num(&c[0]), num(&c[1]));
        assert!(same(units::clean_time(t), expected), "clean_time({t})");
    }
}

#[test]
fn audio_gain_matches_typescript() {
    let fx = fixture();
    for c in cases(&fx, "gainToDb") {
        let (g, expected) = (num(&c[0]), num(&c[1]));
        assert!(
            near(units::gain_to_db(g), expected),
            "gain_to_db({g}) = {}, TypeScript gives {expected}",
            units::gain_to_db(g)
        );
    }
    for c in cases(&fx, "dbToGain") {
        let (db, expected) = (num(&c[0]), num(&c[1]));
        assert!(
            near(units::db_to_gain(db), expected),
            "db_to_gain({db}) = {}, TypeScript gives {expected}",
            units::db_to_gain(db)
        );
    }
}
