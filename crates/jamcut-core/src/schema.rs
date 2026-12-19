//! Composition schema types matching `packages/core/src/schema.ts`.
//!
//! All timeline times are seconds; source times end in `_source_seconds` (serialized as
//! `*SourceSeconds`). Canvas positions are normalized (`0..=1`, origin top-left, `+y` down) and
//! refer to element centers.

use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};

/// Current project JSON schema version.
pub const SCHEMA_VERSION: u32 = 3;

/// Supported project frame rates (`23.976`, `29.97`, `59.94` are labels for NTSC rates).
pub const PROJECT_FPS: &[f64] = &[23.976, 24.0, 25.0, 29.97, 30.0, 50.0, 59.94, 60.0];

/// Supported export frame rates (project rates plus low rates used by GIF export).
pub const EXPORT_FPS: &[f64] = &[10.0, 12.0, 15.0, 23.976, 24.0, 25.0, 29.97, 30.0, 50.0, 59.94, 60.0];

/// Returns `true` if `fps` is one of the allowed project frame rates.
pub fn is_project_fps(fps: f64) -> bool {
    PROJECT_FPS.contains(&fps)
}

/// Returns `true` if `fps` is one of the allowed export frame rates.
pub fn is_export_fps(fps: f64) -> bool {
    EXPORT_FPS.contains(&fps)
}

// ---------------------------------------------------------------- canvas

/// Supported canvas aspect ratios.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum AspectRatio {
    /// Vertical 9:16 video.
    #[serde(rename = "9:16")]
    R9x16,
    /// Widescreen 16:9 video.
    #[serde(rename = "16:9")]
    R16x9,
    /// Square 1:1 canvas.
    #[serde(rename = "1:1")]
    R1x1,
    /// Portrait 4:5 canvas.
    #[serde(rename = "4:5")]
    R4x5,
    /// Classic 4:3 canvas.
    #[serde(rename = "4:3")]
    R4x3,
    /// Portrait 3:4 canvas.
    #[serde(rename = "3:4")]
    R3x4,
    /// Ultrawide 21:9 canvas.
    #[serde(rename = "21:9")]
    R21x9,
    /// Portrait 2:3 canvas.
    #[serde(rename = "2:3")]
    R2x3,
}

/// Output resolution preset.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Resolution {
    /// 720p HD.
    #[serde(rename = "720p")]
    P720,
    /// 1080p Full HD.
    #[serde(rename = "1080p")]
    P1080,
    /// 4K UHD.
    #[serde(rename = "4K")]
    K4,
}

/// Canvas dimensions, frame rate, and background color.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Canvas {
    /// Target aspect ratio.
    pub aspect_ratio: AspectRatio,
    /// Output resolution tier.
    pub resolution: Resolution,
    /// Project frame rate label (see [`PROJECT_FPS`]).
    pub fps: f64,
    /// Hex background color (`#RRGGBB` or `#RRGGBBAA`).
    pub background_color: String,
    /// Automatically fill pillar/letterbox bars with a blurred cover copy of the main clip.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub background_blur: Option<bool>,
}

// ---------------------------------------------------------------- transform & geometry

/// Baseline sizing mode relative to the canvas at scale `1.0`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Fit {
    /// Scale to cover the canvas completely.
    Cover,
    /// Scale to fit inside the canvas without cropping.
    Contain,
}

/// 2D transform applied to a visual element.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Transform {
    /// Normalized center x (`0` = left edge, `1` = right edge).
    pub x: f64,
    /// Normalized center y (`0` = top edge, `1` = bottom edge).
    pub y: f64,
    /// Multiplier on the baseline fit size (`> 0`, `<= 50`).
    pub scale: f64,
    /// Degrees clockwise.
    pub rotation_degrees: f64,
    /// Baseline sizing relative to the canvas at scale `1.0`.
    pub fit: Fit,
}

/// Fractional crop insets (`0..0.99`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Crop {
    /// Left crop inset.
    pub left: f64,
    /// Top crop inset.
    pub top: f64,
    /// Right crop inset.
    pub right: f64,
    /// Bottom crop inset.
    pub bottom: f64,
}

/// Horizontal/vertical flip flags.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Flip {
    /// Mirror horizontally.
    pub horizontal: bool,
    /// Mirror vertically.
    pub vertical: bool,
}

/// Shape of an element mask.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MaskType {
    /// No mask.
    None,
    /// Rounded rectangle mask.
    Rectangle,
    /// Elliptical mask.
    Ellipse,
    /// Linear split mask.
    Line,
    /// Dual-edge shutter mask.
    Shutter,
    /// Heart-shaped mask.
    Heart,
    /// 5-point star mask.
    Star,
    /// Diamond mask.
    Diamond,
    /// Horizontal filmstrip mask.
    Filmstrip,
}

/// Mask settings normalized to the element's own bounding box.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Mask {
    /// Mask shape type.
    #[serde(rename = "type")]
    pub mask_type: MaskType,
    /// Normalized center x.
    pub center_x: f64,
    /// Normalized center y.
    pub center_y: f64,
    /// Normalized width.
    pub size_w: f64,
    /// Normalized height.
    pub size_h: f64,
    /// Corner radius (`0..=1`).
    pub corner_radius: f64,
    /// Edge feather (`0..=1`).
    pub feather: f64,
    /// Rotation in degrees clockwise.
    pub rotation: f64,
    /// Whether the mask is inverted.
    pub invert: bool,
}

/// Compositing blend mode.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum BlendMode {
    /// Standard alpha compositing.
    Normal,
    /// Multiply blend mode.
    Multiply,
    /// Screen blend mode.
    Screen,
    /// Overlay blend mode.
    Overlay,
    /// Darken blend mode.
    Darken,
    /// Lighten blend mode.
    Lighten,
    /// Color dodge blend mode.
    ColorDodge,
    /// Color burn blend mode.
    ColorBurn,
    /// Soft light blend mode.
    SoftLight,
    /// Hard light blend mode.
    HardLight,
    /// Difference blend mode.
    Difference,
    /// Additive blend mode.
    Add,
}

// ---------------------------------------------------------------- keyframes

/// Interpolation curve for a keyframe segment.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum EasingType {
    /// Linear interpolation.
    Linear,
    /// Ease-in interpolation.
    EaseIn,
    /// Ease-out interpolation.
    EaseOut,
    /// Ease-in-out interpolation.
    EaseInOut,
    /// Custom cubic bezier curve.
    CubicBezier,
    /// Step/hold until the next keyframe.
    Hold,
}

/// Keyframe segment easing configuration.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Easing {
    /// Curve type.
    #[serde(rename = "type")]
    pub easing_type: EasingType,
    /// Control points `[x1, y1, x2, y2]` for [`EasingType::CubicBezier`].
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bezier: Option<[f64; 4]>,
}

/// Single keyframe entry relative to an element's start time.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Keyframe {
    /// Seconds from the element's start.
    pub offset_seconds: f64,
    /// Property value at this keyframe.
    pub value: f64,
    /// Easing for the segment from this keyframe to the next.
    pub easing: Easing,
}

/// Map from keyframe property name to ordered keyframes.
pub type Keyframes = BTreeMap<String, Vec<Keyframe>>;

/// Splits `effect.<instanceId>.<param>` into `(instance_id, param)`.
pub fn parse_effect_property(prop: &str) -> Option<(&str, &str)> {
    let rest = prop.strip_prefix("effect.")?;
    let (instance_id, param) = rest.split_once('.')?;
    if instance_id.is_empty() || instance_id.chars().any(char::is_whitespace) || param.is_empty() || param.contains('.')
    {
        return None;
    }
    let mut chars = param.chars();
    let first = chars.next()?;
    if !first.is_ascii_alphabetic() {
        return None;
    }
    if !chars.all(|c| c.is_ascii_alphanumeric() || c == '_') {
        return None;
    }
    Some((instance_id, param))
}

// ---------------------------------------------------------------- color & effects

/// Primary color grade sliders (`-100..=100`, `fade` is `0..=100`).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ColorGrade {
    /// Exposure adjustment.
    pub exposure: f64,
    /// Brightness adjustment.
    pub brightness: f64,
    /// Contrast adjustment.
    pub contrast: f64,
    /// Highlights recovery/boost.
    pub highlights: f64,
    /// Shadows lift/crush.
    pub shadows: f64,
    /// Whites point adjustment.
    pub whites: f64,
    /// Blacks point adjustment.
    pub blacks: f64,
    /// White balance temperature.
    pub temperature: f64,
    /// White balance green/magenta tint.
    pub tint: f64,
    /// Vibrance adjustment.
    pub vibrance: f64,
    /// Saturation adjustment.
    pub saturation: f64,
    /// Midtone clarity adjustment.
    pub clarity: f64,
    /// Black level fade (`0..=100`).
    pub fade: f64,
}

/// One color wheel control.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ColorWheel {
    /// Hue angle in degrees (`0..=360`).
    pub hue: f64,
    /// Push intensity (`0..=100`).
    pub intensity: f64,
}

/// Four-way color wheels.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ColorWheels {
    /// Shadow wheel.
    pub shadows: ColorWheel,
    /// Midtone wheel.
    pub midtones: ColorWheel,
    /// Highlight wheel.
    pub highlights: ColorWheel,
    /// Global offset wheel.
    pub global: ColorWheel,
}

/// Single HSL band adjustment (`-100..=100`).
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HslBand {
    /// Hue shift.
    pub hue: f64,
    /// Saturation shift.
    pub saturation: f64,
    /// Luminance shift.
    pub luminance: f64,
}

/// Eight-band HSL qualifier adjustments.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Hsl {
    /// Red band.
    pub red: HslBand,
    /// Orange band.
    pub orange: HslBand,
    /// Yellow band.
    pub yellow: HslBand,
    /// Green band.
    pub green: HslBand,
    /// Aqua band.
    pub aqua: HslBand,
    /// Blue band.
    pub blue: HslBand,
    /// Purple band.
    pub purple: HslBand,
    /// Magenta band.
    pub magenta: HslBand,
}

/// Control point on a tone curve (`0..=1`).
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CurvePoint {
    /// Input value.
    pub x: f64,
    /// Output value.
    pub y: f64,
}

/// Luma and per-channel tone curves.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Curves {
    /// Luminance curve.
    pub luma: Vec<CurvePoint>,
    /// Red channel curve.
    pub red: Vec<CurvePoint>,
    /// Green channel curve.
    pub green: Vec<CurvePoint>,
    /// Blue channel curve.
    pub blue: Vec<CurvePoint>,
}

/// Reference to a built-in look/filter preset.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LookRef {
    /// Catalog filter id.
    pub id: String,
    /// Strength (`0..=100`).
    pub intensity: f64,
}

/// Reference to a catalog or custom `.cube` LUT.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LutRef {
    /// Catalog id (e.g. `apple_log_to_rec709`) or `custom`.
    pub id: String,
    /// Absolute path for custom `.cube` LUTs.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cube_path: Option<String>,
    /// Strength (`0..=100`).
    pub intensity: f64,
}

/// Combined color settings for a visual or adjustment element.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ColorSettings {
    /// Primary grade sliders.
    pub grade: ColorGrade,
    /// Four-way color wheels.
    pub wheels: ColorWheels,
    /// Eight-band HSL adjustments.
    pub hsl: Hsl,
    /// Tone curves.
    pub curves: Curves,
    /// Optional catalog filter/look.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub filter: Option<LookRef>,
    /// Optional LUT.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub lut: Option<LutRef>,
}

/// Typed value stored in [`EffectInstance::params`].
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum EffectParamValue {
    /// Numeric parameter.
    Number(f64),
    /// String parameter.
    String(String),
    /// Boolean parameter.
    Bool(bool),
}

/// Applied effect instance on an element.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EffectInstance {
    /// Unique instance id on the element.
    pub instance_id: String,
    /// Catalog effect id.
    pub effect_id: String,
    /// Blend intensity (`0..=100`).
    pub intensity: f64,
    /// Effect-specific parameters.
    pub params: BTreeMap<String, EffectParamValue>,
    /// Optional saved cutout mask id for subject effects.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub subject_mask_id: Option<String>,
}

// ---------------------------------------------------------------- speed & audio

/// Control point on a speed curve.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SpeedPoint {
    /// Normalized position within the source span (`0..=1`).
    pub position: f64,
    /// Playback rate at that position (`0.1..=100`).
    pub rate: f64,
}

/// Named speed ramp presets.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "SCREAMING_SNAKE_CASE")]
pub enum SpeedPreset {
    /// Montage curve preset.
    Montage,
    /// Hero curve preset.
    Hero,
    /// Bullet time curve preset.
    Bullet,
    /// Jump cut curve preset.
    JumpCut,
    /// Flash-in curve preset.
    FlashIn,
    /// Flash-out curve preset.
    FlashOut,
    /// Generic ramp preset.
    Ramp,
    /// Strobe preset.
    Strobe,
}

/// Constant or curve playback speed.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "mode", rename_all = "camelCase")]
pub enum Speed {
    /// Uniform playback rate.
    Constant {
        /// Playback rate (`0.1..=100`).
        rate: f64,
    },
    /// Keyed speed curve.
    Curve {
        /// Optional preset name used to generate the curve.
        #[serde(skip_serializing_if = "Option::is_none")]
        preset: Option<SpeedPreset>,
        /// Curve points (at least 2).
        points: Vec<SpeedPoint>,
    },
}

/// Voice isolation / noise reduction settings.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VoiceEnhance {
    /// Whether voice enhancement is enabled.
    pub enabled: bool,
    /// Noise reduction amount (`0..=100`).
    pub reduce_noise: f64,
    /// Voice enhancement amount (`0..=100`).
    pub enhance_voice: f64,
}

/// Automatic ducking under speech.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Ducking {
    /// Whether ducking is enabled.
    pub enabled: bool,
    /// Gain reduction under speech in dB (`-60..=0`).
    pub amount_db: f64,
    /// Attack time in seconds.
    pub attack_seconds: f64,
    /// Release time in seconds.
    pub release_seconds: f64,
}

/// Non-destructive audio effect or voice changer instance on a clip.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioEffectInstance {
    /// Unique instance id on the element.
    pub instance_id: String,
    /// Audio effect catalog id.
    pub effect_id: String,
    /// Wet mix intensity (`0..=100`).
    pub intensity: f64,
    /// Effect-specific parameters.
    pub params: BTreeMap<String, EffectParamValue>,
}

// ---------------------------------------------------------------- text & captions

/// Horizontal text alignment.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TextAlign {
    /// Left aligned.
    Left,
    /// Center aligned.
    Center,
    /// Right aligned.
    Right,
}

/// Styling properties for a text element.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TextStyle {
    /// Font family name.
    pub font_family: String,
    /// Numeric font weight (`100..=1000`).
    pub font_weight: i32,
    /// Italic toggle.
    pub italic: bool,
    /// Font size as a fraction of the canvas short side.
    pub font_size_norm: f64,
    /// Fill color hex.
    pub color: String,
    /// Optional stroke color hex.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stroke_color: Option<String>,
    /// Stroke width as a fraction of font size.
    pub stroke_width: f64,
    /// Optional shadow color hex.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shadow_color: Option<String>,
    /// Shadow blur as a fraction of font size.
    pub shadow_blur: f64,
    /// Shadow horizontal offset.
    pub shadow_offset_x: f64,
    /// Shadow vertical offset.
    pub shadow_offset_y: f64,
    /// Optional background box color hex.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub background_color: Option<String>,
    /// Background padding as a fraction of font size.
    pub background_padding: f64,
    /// Background corner radius (`0..=1`).
    pub background_corner_radius: f64,
    /// Horizontal alignment.
    pub align: TextAlign,
    /// Line height multiplier.
    pub line_height: f64,
    /// Letter spacing adjustment.
    pub letter_spacing: f64,
    /// Render text in uppercase.
    pub uppercase: bool,
    /// Draw underline decoration.
    pub underline: bool,
    /// Wrap width as a fraction of canvas width.
    pub max_width_norm: f64,
    /// Optional second hex color for vertical gradient fills.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fill_gradient_to: Option<String>,
    /// Optional arch/curve amount (`-1..=1`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub curve_amount: Option<f64>,
}

/// Partial text style overrides for captions.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TextStyleOverrides {
    /// Font family override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub font_family: Option<String>,
    /// Font weight override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub font_weight: Option<i32>,
    /// Italic override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub italic: Option<bool>,
    /// Font size override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub font_size_norm: Option<f64>,
    /// Fill color override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    /// Stroke color override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stroke_color: Option<String>,
    /// Stroke width override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stroke_width: Option<f64>,
    /// Shadow color override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shadow_color: Option<String>,
    /// Shadow blur override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shadow_blur: Option<f64>,
    /// Shadow x offset override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shadow_offset_x: Option<f64>,
    /// Shadow y offset override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub shadow_offset_y: Option<f64>,
    /// Background color override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub background_color: Option<String>,
    /// Background padding override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub background_padding: Option<f64>,
    /// Background corner radius override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub background_corner_radius: Option<f64>,
    /// Horizontal alignment override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub align: Option<TextAlign>,
    /// Line height override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub line_height: Option<f64>,
    /// Letter spacing override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub letter_spacing: Option<f64>,
    /// Uppercase override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub uppercase: Option<bool>,
    /// Underline override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub underline: Option<bool>,
    /// Max width override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub max_width_norm: Option<f64>,
    /// Gradient fill end color override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fill_gradient_to: Option<String>,
    /// Text curve amount override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub curve_amount: Option<f64>,
}

/// Reference to a text animation preset and duration.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TextAnimationRef {
    /// Animation preset id.
    pub id: String,
    /// Animation duration in seconds.
    pub duration_seconds: f64,
}

/// In, out, and loop animations for a text element.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TextAnimation {
    /// Entrance animation.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub r#in: Option<TextAnimationRef>,
    /// Exit animation.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub out: Option<TextAnimationRef>,
    /// Loop animation.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub r#loop: Option<TextAnimationRef>,
}

/// Style emphasis applied to a character range inside a text element.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Emphasis {
    /// Start character index (inclusive).
    pub start_char: usize,
    /// End character index (exclusive).
    pub end_char: usize,
    /// Optional color override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
    /// Optional font weight override.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub font_weight: Option<i32>,
    /// Optional scale multiplier.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub scale: Option<f64>,
    /// Optional background highlight color.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub background_color: Option<String>,
}

/// Identifier of a caption word (integer transcript index or string id).
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(untagged)]
pub enum CaptionWordId {
    /// Numeric transcript word id.
    Number(i64),
    /// String word id.
    String(String),
}

/// Single timed word inside a caption element.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptionWord {
    /// Transcript word id.
    pub id: CaptionWordId,
    /// Word text.
    pub text: String,
    /// Start offset relative to caption start (seconds).
    pub start_offset_seconds: f64,
    /// End offset relative to caption start (seconds).
    pub end_offset_seconds: f64,
    /// Whether this word is emphasized/highlighted.
    pub highlighted: bool,
}

// ---------------------------------------------------------------- elements

/// Tier-1 ripple anchor linking a free element to a main-track clip.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ElementAnchor {
    /// Anchored main-track element id.
    pub element_id: String,
    /// Offset in seconds from the anchor's start.
    pub offset_seconds: f64,
}

/// Status of reversed proxy generation for a video element.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ReverseStatus {
    /// No reversed proxy requested.
    None,
    /// Reversed proxy is being generated.
    Pending,
    /// Reversed proxy is ready to play.
    Ready,
}

/// Stabilization metadata on a video element.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StabilizationRef {
    /// Stabilization strength (`0..=100`).
    pub strength: f64,
    /// Stabilized media asset id.
    pub media_id: String,
}

/// Multicam reference on a video element.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MulticamRef {
    /// Multicam group id.
    pub group_id: String,
    /// Camera angle index.
    pub angle: usize,
}

/// Role classification for an audio element.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AudioRole {
    /// Background music.
    Music,
    /// Sound effect.
    Sfx,
    /// Recorded voiceover.
    Voiceover,
    /// Audio extracted from a video clip.
    Extracted,
    /// Synthesized text-to-speech audio.
    Tts,
}

/// Reference to a CapCut-style clip animation preset and duration.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipAnimationRef {
    /// Animation preset id.
    pub id: String,
    /// Duration in seconds.
    pub duration_seconds: f64,
}

/// In, out, and combo animations for any visual element.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipAnimation {
    /// Entrance animation.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub r#in: Option<ClipAnimationRef>,
    /// Exit animation.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub out: Option<ClipAnimationRef>,
    /// Full-clip combo/motion animation.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub combo: Option<ClipAnimationRef>,
}

/// Procedural visual generator settings stored on a `shape` element.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GeneratorConfig {
    /// Generator catalog id.
    pub id: String,
    /// Primary hex color.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color1: Option<String>,
    /// Secondary hex color.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color2: Option<String>,
    /// Optional label text (e.g. lower third or CTA).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub label: Option<String>,
    /// Optional playback speed multiplier.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub speed: Option<f64>,
}

/// Geometric shape kind for a shape element.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ShapeKind {
    /// Rectangle.
    Rectangle,
    /// Ellipse.
    Ellipse,
    /// Line segment.
    Line,
    /// Vertical gradient scrim.
    Scrim,
    /// Procedural animated visual generator.
    Generator,
}

/// Video clip element.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoElement {
    /// Element id.
    pub id: String,
    /// Owning track id.
    pub track_id: String,
    /// Optional display label.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// Timeline start time in seconds.
    pub start: f64,
    /// Timeline duration in seconds.
    pub duration: f64,
    /// Optional tier-1 ripple anchor.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub anchor: Option<ElementAnchor>,
    /// 2D transform.
    pub transform: Transform,
    /// Opacity (`0..=1`).
    pub opacity: f64,
    /// Blend mode.
    pub blend_mode: BlendMode,
    /// Mask configuration.
    pub mask: Mask,
    /// Keyframed properties.
    pub keyframes: Keyframes,
    /// Color grade and effects settings.
    pub color: ColorSettings,
    /// Applied effects stack.
    pub effects: Vec<EffectInstance>,
    /// Optional clip In/Out/Combo animation.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub clip_animation: Option<ClipAnimation>,
    /// Source media asset id.
    pub media_id: String,
    /// Source in-point in seconds.
    pub source_in_source_seconds: f64,
    /// Source span duration before speed scaling.
    pub source_duration_source_seconds: f64,
    /// Playback speed configuration.
    pub speed: Speed,
    /// Whether playback is reversed.
    pub reversed: bool,
    /// Linear audio gain (`0..=10`).
    pub volume: f64,
    /// Mute flag.
    pub muted: bool,
    /// Audio fade-in duration in seconds.
    pub fade_in_seconds: f64,
    /// Audio fade-out duration in seconds.
    pub fade_out_seconds: f64,
    /// Voice enhancement settings.
    pub voice_enhance: VoiceEnhance,
    /// Ducking settings.
    pub ducking: Ducking,
    /// Optional pitch shift in semitones (`-12..=12`), independent of speed.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pitch_semitones: Option<f64>,
    /// Optional non-destructive audio FX / voice changers stack.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub audio_effects: Option<Vec<AudioEffectInstance>>,
    /// Optional crop insets.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub crop: Option<Crop>,
    /// Flip state.
    pub flip: Flip,
    /// True once audio was extracted to a separate element.
    pub audio_detached: bool,
    /// Linked extracted audio element id.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub linked_audio_id: Option<String>,
    /// Reversed proxy status.
    pub reverse_status: ReverseStatus,
    /// Optional stabilized replacement media.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stabilization: Option<StabilizationRef>,
    /// Optional multicam membership.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub multicam: Option<MulticamRef>,
}

/// Still image element.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImageElement {
    /// Element id.
    pub id: String,
    /// Owning track id.
    pub track_id: String,
    /// Optional display label.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// Timeline start time in seconds.
    pub start: f64,
    /// Timeline duration in seconds.
    pub duration: f64,
    /// Optional tier-1 ripple anchor.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub anchor: Option<ElementAnchor>,
    /// 2D transform.
    pub transform: Transform,
    /// Opacity (`0..=1`).
    pub opacity: f64,
    /// Blend mode.
    pub blend_mode: BlendMode,
    /// Mask configuration.
    pub mask: Mask,
    /// Keyframed properties.
    pub keyframes: Keyframes,
    /// Color grade and effects settings.
    pub color: ColorSettings,
    /// Applied effects stack.
    pub effects: Vec<EffectInstance>,
    /// Optional clip In/Out/Combo animation.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub clip_animation: Option<ClipAnimation>,
    /// Source media asset id.
    pub media_id: String,
    /// Optional crop insets.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub crop: Option<Crop>,
    /// Flip state.
    pub flip: Flip,
}

/// Audio clip element.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AudioElement {
    /// Element id.
    pub id: String,
    /// Owning track id.
    pub track_id: String,
    /// Optional display label.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// Timeline start time in seconds.
    pub start: f64,
    /// Timeline duration in seconds.
    pub duration: f64,
    /// Optional tier-1 ripple anchor.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub anchor: Option<ElementAnchor>,
    /// Source media asset id.
    pub media_id: String,
    /// Source in-point in seconds.
    pub source_in_source_seconds: f64,
    /// Source span duration before speed scaling.
    pub source_duration_source_seconds: f64,
    /// Playback speed configuration.
    pub speed: Speed,
    /// Whether playback is reversed.
    pub reversed: bool,
    /// Linear audio gain (`0..=10`).
    pub volume: f64,
    /// Mute flag.
    pub muted: bool,
    /// Audio fade-in duration in seconds.
    pub fade_in_seconds: f64,
    /// Audio fade-out duration in seconds.
    pub fade_out_seconds: f64,
    /// Voice enhancement settings.
    pub voice_enhance: VoiceEnhance,
    /// Ducking settings.
    pub ducking: Ducking,
    /// Optional pitch shift in semitones (`-12..=12`), independent of speed.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub pitch_semitones: Option<f64>,
    /// Optional non-destructive audio FX / voice changers stack.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub audio_effects: Option<Vec<AudioEffectInstance>>,
    /// Keyframed properties.
    pub keyframes: Keyframes,
    /// Audio role.
    pub role: AudioRole,
    /// Linked video element id when extracted.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub linked_video_id: Option<String>,
}

/// Text overlay element.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TextElement {
    /// Element id.
    pub id: String,
    /// Owning track id.
    pub track_id: String,
    /// Optional display label.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// Timeline start time in seconds.
    pub start: f64,
    /// Timeline duration in seconds.
    pub duration: f64,
    /// Optional tier-1 ripple anchor.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub anchor: Option<ElementAnchor>,
    /// 2D transform.
    pub transform: Transform,
    /// Opacity (`0..=1`).
    pub opacity: f64,
    /// Blend mode.
    pub blend_mode: BlendMode,
    /// Mask configuration.
    pub mask: Mask,
    /// Keyframed properties.
    pub keyframes: Keyframes,
    /// Color grade and effects settings.
    pub color: ColorSettings,
    /// Applied effects stack.
    pub effects: Vec<EffectInstance>,
    /// Optional clip In/Out/Combo animation.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub clip_animation: Option<ClipAnimation>,
    /// Display text content.
    pub text: String,
    /// Text style configuration.
    pub style: TextStyle,
    /// Optional source preset id.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub preset_id: Option<String>,
    /// Entrance/exit/loop animations.
    pub animation: TextAnimation,
    /// Per-range emphasis styles.
    pub emphasis: Vec<Emphasis>,
}

/// Captions element containing timed words.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptionElement {
    /// Element id.
    pub id: String,
    /// Owning track id.
    pub track_id: String,
    /// Optional display label.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// Timeline start time in seconds.
    pub start: f64,
    /// Timeline duration in seconds.
    pub duration: f64,
    /// Optional tier-1 ripple anchor.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub anchor: Option<ElementAnchor>,
    /// 2D transform.
    pub transform: Transform,
    /// Opacity (`0..=1`).
    pub opacity: f64,
    /// Blend mode.
    pub blend_mode: BlendMode,
    /// Mask configuration.
    pub mask: Mask,
    /// Keyframed properties.
    pub keyframes: Keyframes,
    /// Color grade and effects settings.
    pub color: ColorSettings,
    /// Applied effects stack.
    pub effects: Vec<EffectInstance>,
    /// Optional clip In/Out/Combo animation.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub clip_animation: Option<ClipAnimation>,
    /// Timed words inside this caption segment.
    pub words: Vec<CaptionWord>,
    /// Caption style catalog id.
    pub style_id: String,
    /// Partial style overrides on top of the style preset.
    pub style_overrides: TextStyleOverrides,
    /// Highlight color for active/emphasized words.
    pub highlight_color: String,
    /// Optional source media asset id used for transcription.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub source_media_id: Option<String>,
}

/// Geometric shape or gradient scrim element.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ShapeElement {
    /// Element id.
    pub id: String,
    /// Owning track id.
    pub track_id: String,
    /// Optional display label.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// Timeline start time in seconds.
    pub start: f64,
    /// Timeline duration in seconds.
    pub duration: f64,
    /// Optional tier-1 ripple anchor.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub anchor: Option<ElementAnchor>,
    /// 2D transform.
    pub transform: Transform,
    /// Opacity (`0..=1`).
    pub opacity: f64,
    /// Blend mode.
    pub blend_mode: BlendMode,
    /// Mask configuration.
    pub mask: Mask,
    /// Keyframed properties.
    pub keyframes: Keyframes,
    /// Color grade and effects settings.
    pub color: ColorSettings,
    /// Applied effects stack.
    pub effects: Vec<EffectInstance>,
    /// Optional clip In/Out/Combo animation.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub clip_animation: Option<ClipAnimation>,
    /// Shape kind.
    pub shape: ShapeKind,
    /// Width as a fraction of canvas width.
    pub width_norm: f64,
    /// Height as a fraction of canvas height.
    pub height_norm: f64,
    /// Fill color hex.
    pub fill_color: String,
    /// Optional bottom gradient color for scrims.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub gradient_to_color: Option<String>,
    /// Optional stroke color hex.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub stroke_color: Option<String>,
    /// Stroke width fraction.
    pub stroke_width: f64,
    /// Corner radius fraction.
    pub corner_radius: f64,
    /// Optional procedural generator configuration.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub generator: Option<GeneratorConfig>,
}

/// Sticker or saved cutout element.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StickerElement {
    /// Element id.
    pub id: String,
    /// Owning track id.
    pub track_id: String,
    /// Optional display label.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// Timeline start time in seconds.
    pub start: f64,
    /// Timeline duration in seconds.
    pub duration: f64,
    /// Optional tier-1 ripple anchor.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub anchor: Option<ElementAnchor>,
    /// 2D transform.
    pub transform: Transform,
    /// Opacity (`0..=1`).
    pub opacity: f64,
    /// Blend mode.
    pub blend_mode: BlendMode,
    /// Mask configuration.
    pub mask: Mask,
    /// Keyframed properties.
    pub keyframes: Keyframes,
    /// Color grade and effects settings.
    pub color: ColorSettings,
    /// Applied effects stack.
    pub effects: Vec<EffectInstance>,
    /// Optional clip In/Out/Combo animation.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub clip_animation: Option<ClipAnimation>,
    /// Optional sticker catalog id.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sticker_id: Option<String>,
    /// Optional saved cutout mask id.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cutout_mask_id: Option<String>,
}

/// Adjustment layer element affecting layers below it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdjustmentElement {
    /// Element id.
    pub id: String,
    /// Owning track id.
    pub track_id: String,
    /// Optional display label.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// Timeline start time in seconds.
    pub start: f64,
    /// Timeline duration in seconds.
    pub duration: f64,
    /// Optional tier-1 ripple anchor.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub anchor: Option<ElementAnchor>,
    /// Opacity (`0..=1`).
    pub opacity: f64,
    /// Keyframed properties.
    pub keyframes: Keyframes,
    /// Color grade and effects settings.
    pub color: ColorSettings,
    /// Applied effects stack.
    pub effects: Vec<EffectInstance>,
}

/// Compound clip referencing a nested [`Sequence`].
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CompoundElement {
    /// Element id.
    pub id: String,
    /// Owning track id.
    pub track_id: String,
    /// Optional display label.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    /// Timeline start time in seconds.
    pub start: f64,
    /// Timeline duration in seconds.
    pub duration: f64,
    /// Optional tier-1 ripple anchor.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub anchor: Option<ElementAnchor>,
    /// 2D transform.
    pub transform: Transform,
    /// Opacity (`0..=1`).
    pub opacity: f64,
    /// Blend mode.
    pub blend_mode: BlendMode,
    /// Mask configuration.
    pub mask: Mask,
    /// Keyframed properties.
    pub keyframes: Keyframes,
    /// Color grade and effects settings.
    pub color: ColorSettings,
    /// Applied effects stack.
    pub effects: Vec<EffectInstance>,
    /// Optional clip In/Out/Combo animation.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub clip_animation: Option<ClipAnimation>,
    /// Nested sequence id in [`Project::sequences`].
    pub sequence_id: String,
    /// Start offset inside the nested sequence (seconds).
    pub source_in_source_seconds: f64,
    /// Audio gain applied to the nested mix (`0..=4`).
    pub volume: f64,
    /// Mute flag for the nested mix.
    pub muted: bool,
}

/// Tagged union of all timeline element kinds.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Element {
    /// Video clip.
    Video(VideoElement),
    /// Still image clip.
    Image(ImageElement),
    /// Audio clip.
    Audio(AudioElement),
    /// Text overlay.
    Text(TextElement),
    /// Captions clip.
    Caption(CaptionElement),
    /// Shape or scrim.
    Shape(ShapeElement),
    /// Sticker or cutout.
    Sticker(StickerElement),
    /// Adjustment layer.
    Adjustment(AdjustmentElement),
    /// Nested compound clip.
    Compound(CompoundElement),
}

// ---------------------------------------------------------------- tracks

/// Track category controlling compatible elements and compositing order.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TrackKind {
    /// Magnetic primary storyline track.
    Main,
    /// Visual overlay lane.
    Overlay,
    /// Adjustment layer lane.
    Adjustment,
    /// Shape lane.
    Shape,
    /// Text lane.
    Text,
    /// Sticker lane.
    Sticker,
    /// Caption lane.
    Caption,
    /// Music lane.
    Music,
    /// Sound effects lane.
    Sfx,
    /// Voiceover lane.
    Voiceover,
    /// General audio lane.
    Audio,
}

/// Track layout behavior.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum TrackBehavior {
    /// Contiguous magnetic storyline.
    Magnetic,
    /// Free-positioned lane.
    Free,
}

/// Single track on a timeline or nested sequence.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Track {
    /// Track id.
    pub id: String,
    /// Track kind.
    pub kind: TrackKind,
    /// Layout behavior.
    pub behavior: TrackBehavior,
    /// Display name.
    pub name: String,
    /// Prevents edits when `true`.
    pub locked: bool,
    /// Hides visual output when `true`.
    pub hidden: bool,
    /// Mutes audio output when `true`.
    pub muted: bool,
    /// Ordered element ids (playback order on main track, start-sorted on free tracks).
    pub element_ids: Vec<String>,
}

// ---------------------------------------------------------------- media

/// Media asset kind.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MediaKind {
    /// Video container.
    Video,
    /// Audio file.
    Audio,
    /// Still image file.
    Image,
}

/// Imported media asset metadata.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaAsset {
    /// Media id.
    pub id: String,
    /// Asset kind.
    pub kind: MediaKind,
    /// Display name.
    pub name: String,
    /// Source file path.
    pub path: String,
    /// Optional media folder id.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub folder_id: Option<String>,
    /// Source duration in seconds (omitted for still images).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration_source_seconds: Option<f64>,
    /// Pixel width.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub width: Option<u32>,
    /// Pixel height.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub height: Option<u32>,
    /// Source frame rate.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fps: Option<f64>,
    /// Whether the asset has a video stream.
    pub has_video: bool,
    /// Whether the asset has an audio stream.
    pub has_audio: bool,
    /// Video codec name.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub video_codec: Option<String>,
    /// Audio codec name.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub audio_codec: Option<String>,
    /// Color matrix (e.g. `bt709`, `bt2020nc`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color_space: Option<String>,
    /// Transfer characteristic (e.g. `bt709`, `arib-std-b67`, `smpte2084`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color_transfer: Option<String>,
    /// HDR peak brightness in nits.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub hdr_peak_nits: Option<f64>,
    /// Presentation time of the first video frame.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub video_start_source_seconds: Option<f64>,
    /// Audio channel count.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub audio_channels: Option<u32>,
    /// Audio sample rate in Hz.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sample_rate: Option<u32>,
    /// File size in bytes.
    pub size_bytes: u64,
    /// Import timestamp (ms since epoch).
    pub imported_at: i64,
    /// Optional creation timestamp (ms since epoch).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub created_at: Option<i64>,
    /// Optional proxy file path.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub proxy_path: Option<String>,
}

/// Media bin folder node.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaFolder {
    /// Folder id.
    pub id: String,
    /// Folder display name.
    pub name: String,
    /// Optional parent folder id.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parent_id: Option<String>,
}

// ---------------------------------------------------------------- transitions, markers, settings

/// Transition between two adjacent main-track elements.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Transition {
    /// Transition id.
    pub id: String,
    /// Transition catalog type id.
    #[serde(rename = "type")]
    pub transition_type: String,
    /// Element before the cut.
    pub from_element_id: String,
    /// Element after the cut.
    pub to_element_id: String,
    /// Transition duration in seconds.
    pub duration_seconds: f64,
}

/// Automatic beat detection density setting.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum BeatDensity {
    /// Off.
    Off,
    /// Lowest density.
    Lowest,
    /// Low density.
    Low,
    /// Medium density.
    Medium,
    /// High density.
    High,
    /// Extreme density.
    Extreme,
}

/// Origin of a beat marker.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum BeatMarkerSource {
    /// Added manually by the user.
    Manual,
    /// Detected automatically.
    Auto,
}

/// Musical beat marker on the timeline.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BeatMarker {
    /// Beat marker id.
    pub id: String,
    /// Timeline time in seconds.
    pub time_seconds: f64,
    /// Origin of this beat marker.
    pub source: BeatMarkerSource,
    /// Optional beat strength (`0..=1`).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub strength: Option<f64>,
}

/// Timeline marker kind.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum MarkerKind {
    /// Editing note marker.
    Note,
    /// Exportable chapter marker.
    Chapter,
}

/// Named timeline marker or chapter.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Marker {
    /// Marker id.
    pub id: String,
    /// Timeline time in seconds.
    pub time_seconds: f64,
    /// Display name (up to 100 characters).
    pub name: String,
    /// Marker kind.
    pub kind: MarkerKind,
    /// Optional `#RRGGBB` display color.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub color: Option<String>,
}

/// Ripple and snapping preferences.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RippleSettings {
    /// Main-track magnetic gap closing.
    pub magnet_enabled: bool,
    /// Timeline edge snapping.
    pub snapping_enabled: bool,
    /// Anchored free elements ripple with their main-track anchor.
    pub tier1_ripple_enabled: bool,
    /// Unanchored free elements ripple with main-track edits.
    pub tier2_ripple_enabled: bool,
}

/// Teleprompter panel settings.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TeleprompterSettings {
    /// Script body text.
    pub text: String,
    /// Display font size in pixels.
    pub font_size: f64,
    /// Scroll speed in words per minute.
    pub scroll_speed: f64,
}

/// Export output format.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ExportFormat {
    /// Video container file.
    Video,
    /// Animated GIF.
    Gif,
    /// WebM video.
    Webm,
    /// Audio-only mix.
    Audio,
    /// Still frame image.
    Still,
}

/// Audio-only export format.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum AudioFormat {
    /// MP3 audio.
    Mp3,
    /// WAV PCM audio.
    Wav,
}

/// Video codec selection.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum VideoCodec {
    /// H.264 / AVC.
    H264,
    /// H.265 / HEVC.
    Hevc,
    /// Apple ProRes.
    Prores,
}

/// Export quality tier.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ExportQuality {
    /// Low bitrate.
    Low,
    /// Medium bitrate.
    Medium,
    /// High bitrate.
    High,
    /// Maximum quality.
    Max,
}

/// Video container format.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum Container {
    /// MPEG-4 container.
    Mp4,
    /// QuickTime container.
    Mov,
}

/// Project export configuration.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportSettings {
    /// Output format (added in schema v3).
    pub format: ExportFormat,
    /// Audio-only format (added in schema v3).
    pub audio_format: AudioFormat,
    /// Export resolution preset.
    pub resolution: Resolution,
    /// Export frame rate label (see [`EXPORT_FPS`]).
    pub fps: f64,
    /// Video codec.
    pub codec: VideoCodec,
    /// Quality tier.
    pub quality: ExportQuality,
    /// Output container format.
    pub container: Container,
    /// Audio bitrate in kbps (`64..=512`).
    pub audio_bitrate_kbps: u32,
    /// Burn captions into the video image.
    pub burn_in_captions: bool,
    /// Optional target output directory.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub output_dir: Option<String>,
    /// Optional output file name.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub file_name: Option<String>,
}

/// Single camera angle inside a [`MulticamGroup`].
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MulticamAngle {
    /// Source media asset id.
    pub media_id: String,
    /// Clock time of this file's first frame.
    pub offset_seconds: f64,
    /// Display label.
    pub label: String,
}

/// Shared audio reference for a [`MulticamGroup`].
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MulticamAudio {
    /// Audio source media asset id.
    pub media_id: String,
    /// Clock offset in seconds.
    pub offset_seconds: f64,
}

/// Synchronized multicam camera group.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct MulticamGroup {
    /// Group id.
    pub id: String,
    /// Group display name.
    pub name: String,
    /// Synchronized camera angles (`2..=16`).
    pub angles: Vec<MulticamAngle>,
    /// Audio track used throughout the group.
    pub audio: MulticamAudio,
}

/// Nested sequence referenced by one or more [`CompoundElement`] clips.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Sequence {
    /// Sequence id.
    pub id: String,
    /// Sequence display name.
    pub name: String,
    /// Sequence tracks (index 0 is the main track).
    pub tracks: Vec<Track>,
    /// Elements living inside this sequence.
    pub elements: BTreeMap<String, Element>,
    /// Transitions inside this sequence.
    pub transitions: Vec<Transition>,
    /// Total duration of the sequence in seconds.
    pub duration_seconds: f64,
}

/// Root project document (schema v3).
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Project {
    /// Must equal [`SCHEMA_VERSION`].
    pub schema_version: u32,
    /// Project id.
    pub id: String,
    /// Project name.
    pub name: String,
    /// Creation timestamp (ms since epoch).
    pub created_at: i64,
    /// Canvas settings.
    pub canvas: Canvas,
    /// Timeline tracks (index 0 is always the main track).
    pub tracks: Vec<Track>,
    /// Top-level timeline elements keyed by id.
    pub elements: BTreeMap<String, Element>,
    /// Imported media assets keyed by id.
    pub media: BTreeMap<String, MediaAsset>,
    /// Media bin folders.
    pub media_folders: Vec<MediaFolder>,
    /// Main-track transitions.
    pub transitions: Vec<Transition>,
    /// Beat markers.
    pub beat_markers: Vec<BeatMarker>,
    /// Named markers and chapters sorted by time.
    pub markers: Vec<Marker>,
    /// Auto beat detection density.
    pub beat_density: BeatDensity,
    /// Ripple and snapping preferences.
    pub ripple_settings: RippleSettings,
    /// Teleprompter state.
    pub teleprompter: TeleprompterSettings,
    /// Export preferences.
    pub export_settings: ExportSettings,
    /// Creator brief / notes recorded by agents.
    pub brief: String,
    /// Optional multicam groups keyed by id.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub multicams: Option<BTreeMap<String, MulticamGroup>>,
    /// Optional nested sequences keyed by id.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub sequences: Option<BTreeMap<String, Sequence>>,
}
