//! The Rust schema types must deserialize and round-trip real project JSON emitted by
//! `@jamcut/core` (recorded by `scripts/parity/record.mjs`).

use jamcut_core::schema::{
    AspectRatio, Element, MarkerKind, Project, Resolution, SCHEMA_VERSION, is_export_fps, is_project_fps,
    parse_effect_property,
};
use serde_json::Value;

const SNAPSHOT_FIXTURE: &str = include_str!("fixtures/recordings/project_snapshot.json");
const RECORDING_FIXTURE: &str = include_str!("fixtures/recordings/core_ops.json");

/// Compares two JSON values structurally while treating numerically equal JSON numbers
/// (e.g. `30` and `30.0`) as identical.
fn assert_json_eq(actual: &Value, expected: &Value, path: &str) {
    match (actual, expected) {
        (Value::Null, Value::Null) => {}
        (Value::Bool(a), Value::Bool(b)) => assert_eq!(a, b, "bool mismatch at {path}"),
        (Value::Number(a), Value::Number(b)) => {
            let (af, bf) = (a.as_f64().unwrap(), b.as_f64().unwrap());
            assert_eq!(af, bf, "number mismatch at {path}: actual={a}, expected={b}");
        }
        (Value::String(a), Value::String(b)) => assert_eq!(a, b, "string mismatch at {path}"),
        (Value::Array(a), Value::Array(b)) => {
            assert_eq!(a.len(), b.len(), "array length mismatch at {path}");
            for (i, (av, bv)) in a.iter().zip(b.iter()).enumerate() {
                assert_json_eq(av, bv, &format!("{path}[{i}]"));
            }
        }
        (Value::Object(a), Value::Object(b)) => {
            for (k, bv) in b {
                let av = a
                    .get(k)
                    .unwrap_or_else(|| panic!("missing key {path}.{k} in serialized output"));
                assert_json_eq(av, bv, &format!("{path}.{k}"));
            }
            for k in a.keys() {
                assert!(
                    b.contains_key(k),
                    "unexpected extra key {path}.{k} in serialized output"
                );
            }
        }
        _ => panic!("type mismatch at {path}: actual={actual}, expected={expected}"),
    }
}

#[test]
fn project_snapshot_round_trips_losslessly() {
    let original: Value = serde_json::from_str(SNAPSHOT_FIXTURE).expect("project_snapshot.json is valid JSON");
    let project: Project = serde_json::from_value(original.clone()).expect("snapshot deserializes into Project");

    assert_eq!(project.schema_version, SCHEMA_VERSION);
    assert_eq!(project.name, "Parity Session");
    assert_eq!(project.canvas.aspect_ratio, AspectRatio::R16x9);
    assert_eq!(project.canvas.resolution, Resolution::P1080);
    assert!(is_project_fps(project.canvas.fps));
    assert!(is_export_fps(project.export_settings.fps));

    // Media ops removed unused1 and purged unused2, leaving 3 active assets.
    assert_eq!(project.media.len(), 3);
    assert!(project.media.values().any(|m| m.path == "/relinked/logo_v2.png"));

    // Markers and beat markers preserved.
    assert_eq!(project.markers.len(), 2);
    assert_eq!(project.markers[0].kind, MarkerKind::Chapter);
    assert_eq!(project.markers[0].name, "Intro");
    assert_eq!(project.beat_markers.len(), 1);
    assert_eq!(project.brief, "Parity verification session.");

    // Compound clip points to a renamed nested sequence containing edited elements.
    let compound = project
        .elements
        .values()
        .find_map(|el| match el {
            Element::Compound(c) => Some(c),
            _ => None,
        })
        .expect("project has a compound element");
    let sequences = project.sequences.as_ref().expect("project has sequences");
    let seq = sequences
        .get(&compound.sequence_id)
        .expect("compound references an existing sequence");
    assert_eq!(seq.name, "Opening Cut");
    assert!(seq.elements.values().any(|el| matches!(el, Element::Text(_))));

    // Renamed audio element preserved.
    assert!(project.elements.values().any(|el| match el {
        Element::Audio(a) => a.name.as_deref() == Some("Main Bed"),
        _ => false,
    }));

    // Keyframes preserved including cubicBezier grade keyframe.
    let img = project
        .elements
        .values()
        .find_map(|el| match el {
            Element::Image(i) => Some(i),
            _ => None,
        })
        .expect("project has an image element");
    assert_eq!(img.keyframes.get("opacity").map(Vec::len), Some(2));
    assert_eq!(img.keyframes.get("grade.exposure").map(Vec::len), Some(1));

    let round_tripped = serde_json::to_value(&project).expect("Project serializes back to JSON");
    assert_json_eq(&round_tripped, &original, "$");
}

#[test]
fn every_recorded_step_project_round_trips() {
    let recording: Value = serde_json::from_str(RECORDING_FIXTURE).expect("core_ops.json is valid JSON");
    assert_eq!(recording["schemaVersion"].as_u64(), Some(SCHEMA_VERSION as u64));
    assert_eq!(recording["recordedAt"].as_str(), Some("deterministic"));

    let steps = recording["steps"].as_array().expect("steps is an array");
    assert!(steps.len() >= 10, "expected at least 10 recorded steps");

    for (idx, step) in steps.iter().enumerate() {
        let tool = step["tool"].as_str().unwrap_or("<unknown>");
        let original = &step["project"];
        let project: Project = serde_json::from_value(original.clone())
            .unwrap_or_else(|e| panic!("step {idx} ({tool}) failed to deserialize: {e}"));
        assert_eq!(project.schema_version, SCHEMA_VERSION);
        let round_tripped =
            serde_json::to_value(&project).unwrap_or_else(|e| panic!("step {idx} ({tool}) failed to serialize: {e}"));
        assert_json_eq(&round_tripped, original, &format!("steps[{idx}]({tool}).project"));
    }
}

#[test]
fn schema_helpers_match_rules() {
    assert!(is_project_fps(29.97));
    assert!(!is_project_fps(12.0));
    assert!(is_export_fps(12.0));
    assert!(!is_export_fps(48.0));

    assert_eq!(
        parse_effect_property("effect.fx_1.intensity"),
        Some(("fx_1", "intensity"))
    );
    assert_eq!(
        parse_effect_property("effect.fx_1.blur_radius"),
        Some(("fx_1", "blur_radius"))
    );
    assert_eq!(parse_effect_property("grade.exposure"), None);
    assert_eq!(parse_effect_property("effect.bad id.intensity"), None);
    assert_eq!(parse_effect_property("effect.fx_1.1bad"), None);
    assert_eq!(parse_effect_property("effect.fx_1.a.b"), None);
}
