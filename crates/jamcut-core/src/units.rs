//! Global unit conventions, ported from `packages/core/src/units.ts`.
//!
//! - Timeline time is `f64` seconds; 0 is the start of the composition.
//! - Source asset timestamps are always named `*_source_seconds`.
//! - Audio volume is a linear gain fraction in `[0, 10]` (1 = unity / 0 dB, 10 = +20 dB).
//!
//! Rounding follows JavaScript's `Math.round` (halves round up, towards +∞), not Rust's
//! `f64::round` (halves round away from zero), so both engines land on the same frame.

/// Tolerance used for all time comparisons (1 microsecond).
pub const EPS: f64 = 1e-6;

/// Maximum linear gain (+20 dB).
pub const MAX_GAIN: f64 = 10.0;

/// Minimum element duration on the timeline (seconds).
pub const MIN_DURATION: f64 = 1.0 / 240.0;

/// Whether two times are equal within [`EPS`].
pub fn approx_eq(a: f64, b: f64) -> bool {
    approx_eq_within(a, b, EPS)
}

/// Whether two values are equal within `eps`.
pub fn approx_eq_within(a: f64, b: f64, eps: f64) -> bool {
    (a - b).abs() <= eps
}

/// `value` limited to `[min, max]`. Unlike [`f64::clamp`] it never panics when `min > max`
/// (it returns `max`, as the TypeScript version does).
pub fn clamp(value: f64, min: f64, max: f64) -> f64 {
    value.max(min).min(max)
}

/// JavaScript's `Math.round`: the nearest integer, with halves rounded towards +∞.
pub fn js_round(x: f64) -> f64 {
    if !x.is_finite() {
        return x;
    }
    let floor = x.floor();
    let rounded = if x - floor >= 0.5 { floor + 1.0 } else { floor };
    // Math.round keeps the sign of zero: Math.round(-0.2) is -0.
    if rounded == 0.0 && x.is_sign_negative() {
        -0.0
    } else {
        rounded
    }
}

/// Rounds away binary floating noise (nanosecond resolution) without changing meaningful precision.
pub fn clean_time(seconds: f64) -> f64 {
    let r = js_round(seconds * 1e9) / 1e9;
    if r == 0.0 { 0.0 } else { r }
}

/// Linear gain to decibels. Gain 0 (or less) returns -∞.
pub fn gain_to_db(gain: f64) -> f64 {
    if gain <= 0.0 {
        return f64::NEG_INFINITY;
    }
    20.0 * gain.log10()
}

/// Decibels to linear gain, clamped to `[0, MAX_GAIN]`.
pub fn db_to_gain(db: f64) -> f64 {
    if !db.is_finite() {
        return if db < 0.0 { 0.0 } else { MAX_GAIN };
    }
    clamp(10f64.powf(db / 20.0), 0.0, MAX_GAIN)
}

/// The nominal rate (24, 30, 60…) when `fps` is an NTSC rate such as 29.97.
fn ntsc_base(fps: f64) -> Option<f64> {
    [24.0, 30.0, 48.0, 60.0, 120.0]
        .into_iter()
        .find(|base| (fps - base * 1000.0 / 1001.0).abs() < 0.02)
}

/// The exact rate behind a frame rate label: 29.97 (or 29.97003) is 30000/1001, and likewise
/// 23.976 and 59.94. Other rates are returned as they are. Idempotent.
pub fn exact_fps(fps: f64) -> f64 {
    match ntsc_base(fps) {
        Some(base) => base * 1000.0 / 1001.0,
        None => fps,
    }
}

/// Frame rate as FFmpeg expects it: `"30000/1001"` for NTSC rates, otherwise the number.
pub fn fps_rational(fps: f64) -> String {
    match ntsc_base(fps) {
        Some(base) => format!("{}/1001", base * 1000.0),
        None => format!("{}", js_round(fps * 1000.0) / 1000.0),
    }
}

/// Whether a rate uses drop-frame timecode (29.97 and 59.94).
pub fn is_drop_frame(fps: f64) -> bool {
    matches!(ntsc_base(fps), Some(base) if base == 30.0 || base == 60.0)
}

/// SMPTE-style timecode `MM:SS:FF` for a time (minutes are not wrapped into hours). 29.97 and
/// 59.94 use drop-frame (`MM:SS;FF`): frame labels 0–1 (0–3 at 59.94) are skipped at each minute
/// except every tenth, so the timecode keeps up with the clock. Other rates count frames within
/// the second.
pub fn format_timecode(seconds: f64, fps: f64) -> String {
    let t = seconds.max(0.0);
    if !is_drop_frame(fps) {
        let whole = (t + 1e-9).floor();
        let rate = exact_fps(fps);
        let f = (rate.ceil() - 1.0).min(((t - whole) * rate + 1e-6).floor());
        return format!("{:02}:{:02}:{:02}", (whole / 60.0).floor(), whole % 60.0, f);
    }
    let nominal = js_round(fps);
    let drop = nominal / 15.0; // 2 at 29.97, 4 at 59.94
    let per10 = nominal * 600.0 - drop * 9.0;
    let per_min = nominal * 60.0 - drop;
    let mut frame = (t * exact_fps(fps) + 1e-6).floor();
    let tens = (frame / per10).floor();
    let rem = frame % per10;
    frame += drop * 9.0 * tens
        + if rem > drop {
            drop * ((rem - drop) / per_min).floor()
        } else {
            0.0
        };
    let ff = frame % nominal;
    let ss = (frame / nominal).floor() % 60.0;
    let mm = (frame / (nominal * 60.0)).floor();
    format!("{mm:02}:{ss:02};{ff:02}")
}

/// Nearest frame index for a time at a given frame rate.
pub fn to_frame(seconds: f64, fps: f64) -> f64 {
    js_round(seconds * exact_fps(fps) + 1e-9)
}

/// The start time of a frame.
pub fn frame_to_seconds(frame: f64, fps: f64) -> f64 {
    clean_time(frame / exact_fps(fps))
}

/// Snap a timeline time to the nearest project frame boundary.
pub fn snap_project_frame(seconds: f64, fps: f64) -> f64 {
    frame_to_seconds(to_frame(seconds, fps), fps)
}

/// Round a source time up to the next source frame boundary (no-op when already on a boundary).
pub fn source_frame_ceil(source_seconds: f64, source_fps: f64) -> f64 {
    let fps = exact_fps(source_fps);
    clean_time((source_seconds * fps - 1e-6).ceil() / fps)
}

/// Duration of one frame at the given rate.
pub fn frame_duration(fps: f64) -> f64 {
    1.0 / exact_fps(fps)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn close(a: f64, b: f64, digits: i32) -> bool {
        (a - b).abs() < 10f64.powi(-digits) / 2.0
    }

    #[test]
    fn converts_gain_and_db() {
        assert!(close(gain_to_db(1.0), 0.0, 2));
        assert!(close(gain_to_db(10.0), 20.0, 2));
        assert_eq!(gain_to_db(0.0), f64::NEG_INFINITY);
        assert!(close(db_to_gain(20.0), 10.0, 2));
        assert!(close(db_to_gain(-6.0), 0.501, 3));
        assert_eq!(db_to_gain(40.0), 10.0);
        assert_eq!(db_to_gain(f64::NEG_INFINITY), 0.0);
    }

    #[test]
    fn snaps_to_frames() {
        assert_eq!(to_frame(1.0166, 30.0), 30.0);
        assert!(close(snap_project_frame(1.02, 30.0), 1.0333333, 6));
        assert!(close(source_frame_ceil(1.01, 24.0), 25.0 / 24.0, 9));
        assert_eq!(source_frame_ceil(1.0, 24.0), 1.0);
    }

    #[test]
    fn treats_ntsc_rates_as_exact_1001_rationals() {
        assert_eq!(exact_fps(29.97), 30000.0 / 1001.0);
        assert_eq!(exact_fps(30000.0 / 1001.0), 30000.0 / 1001.0);
        assert_eq!(exact_fps(23.976), 24000.0 / 1001.0);
        assert_eq!(exact_fps(59.94), 60000.0 / 1001.0);
        assert_eq!(exact_fps(25.0), 25.0);
        assert_eq!(fps_rational(29.97), "30000/1001");
        assert_eq!(fps_rational(59.94), "60000/1001");
        assert_eq!(fps_rational(30.0), "30");
        assert_eq!(fps_rational(12.5), "12.5");
    }

    #[test]
    fn does_not_drift_over_ten_minutes_at_29_97() {
        assert_eq!(to_frame(600.0, 29.97), 17982.0);
        assert_eq!(frame_to_seconds(17982.0, 29.97), 599.9994);
        assert_eq!(frame_to_seconds(107892.0, 29.97), 3599.9964);
    }

    #[test]
    fn formats_drop_frame_timecode() {
        let at = |frame: f64, fps: f64| format_timecode(frame / exact_fps(fps), fps);
        assert_eq!(at(0.0, 29.97), "00:00;00");
        assert_eq!(at(1799.0, 29.97), "00:59;29");
        assert_eq!(at(1800.0, 29.97), "01:00;02"); // ;00 and ;01 are skipped at each minute
        assert_eq!(at(17981.0, 29.97), "09:59;29");
        assert_eq!(at(17982.0, 29.97), "10:00;00"); // ...except every tenth
        assert_eq!(format_timecode(600.0, 29.97), "10:00;00");
        assert_eq!(at(3600.0, 59.94), "01:00;04");
        assert_eq!(format_timecode(600.0, 59.94), "10:00;00");
        assert_eq!(format_timecode(61.5, 30.0), "01:01:15");
        assert_eq!(format_timecode(1.0 - 1e-4, 23.976), "00:00:23");
    }

    #[test]
    fn rounds_like_javascript() {
        assert_eq!(js_round(2.5), 3.0);
        assert_eq!(js_round(-2.5), -2.0);
        assert_eq!(js_round(0.49999999999999994), 0.0);
        assert!(js_round(-0.2).is_sign_negative());
        assert_eq!(clean_time(-1e-12), 0.0);
        assert!(clean_time(-1e-12).is_sign_positive());
    }
}
