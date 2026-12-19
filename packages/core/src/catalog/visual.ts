import type { ColorGrade, ElementType } from "../schema.js";
import type { CatalogItem } from "./types.js";

type G = Partial<ColorGrade>;

/** Original filter looks, expressed as grade offsets (applied at the filter's intensity). */
const FILTERS: [string, string, string, G][] = [
  ["vivid", "Vivid", "color", { saturation: 25, vibrance: 20, contrast: 10 }],
  ["warm", "Warm", "color", { temperature: 30, tint: 5, vibrance: 10 }],
  ["cool", "Cool", "color", { temperature: -30, tint: -5 }],
  ["golden_hour", "Golden Hour", "color", { temperature: 40, highlights: -10, shadows: 10, saturation: 10 }],
  ["teal_orange", "Teal & Orange", "cinematic", { temperature: 10, contrast: 15, saturation: 10, shadows: -5 }],
  ["moody", "Moody", "cinematic", { exposure: -10, contrast: 20, saturation: -20, blacks: -15 }],
  ["film_fade", "Film Fade", "cinematic", { fade: 30, contrast: -10, saturation: -10 }],
  ["noir", "Noir", "mono", { saturation: -100, contrast: 30, clarity: 15 }],
  ["silver", "Silver", "mono", { saturation: -100, contrast: 10, fade: 15 }],
  ["sepia", "Sepia", "mono", { saturation: -70, temperature: 45, fade: 10 }],
  ["bright_airy", "Bright & Airy", "light", { exposure: 15, highlights: -15, shadows: 25, saturation: -5 }],
  ["pastel", "Pastel", "light", { saturation: -25, fade: 20, brightness: 10 }],
  ["punchy", "Punchy", "color", { contrast: 30, clarity: 20, vibrance: 15 }],
  ["matte", "Matte", "cinematic", { fade: 25, blacks: 15, contrast: -5 }],
  ["crisp", "Crisp", "detail", { clarity: 35, contrast: 10, whites: 10 }],
  ["sunset", "Sunset", "color", { temperature: 35, tint: 15, saturation: 15 }],
  ["forest", "Forest", "color", { temperature: -10, tint: -20, saturation: 10 }],
  ["night", "Night", "cinematic", { temperature: -35, exposure: -15, contrast: 15 }],
  ["vintage", "Vintage", "retro", { fade: 20, temperature: 20, saturation: -15, contrast: -10 }],
  ["polaroid", "Instant", "retro", { fade: 15, temperature: 15, tint: 10, highlights: -10 }],
  ["vibrant_food", "Food", "subject", { saturation: 20, temperature: 15, clarity: 10 }],
  ["portrait_soft", "Soft Portrait", "subject", { clarity: -20, highlights: -10, temperature: 8 }],
  ["urban", "Urban", "cinematic", { saturation: -30, contrast: 25, clarity: 20 }],
  ["dream", "Dream", "light", { clarity: -30, exposure: 10, fade: 10 }],
];

export const FILTERS_CATALOG: CatalogItem<{ grade: G }>[] = [
  { id: "none", name: "None", category: "basic", data: { grade: {} } },
  ...FILTERS.map(([id, name, category, grade]) => ({ id, name, category, data: { grade } })),
];

const ADJUST: [string, string, G][] = [
  ["auto", "Auto", { exposure: 5, contrast: 8, shadows: 10, highlights: -8, vibrance: 8 }],
  ["brighten", "Brighten", { exposure: 15, shadows: 15 }],
  ["darken", "Darken", { exposure: -15, highlights: -10 }],
  ["more_contrast", "More Contrast", { contrast: 25, blacks: -10, whites: 10 }],
  ["less_contrast", "Less Contrast", { contrast: -25, fade: 10 }],
  ["recover_highlights", "Recover Highlights", { highlights: -40, whites: -15 }],
  ["lift_shadows", "Lift Shadows", { shadows: 40, blacks: 10 }],
  ["warm_up", "Warm Up", { temperature: 20 }],
  ["cool_down", "Cool Down", { temperature: -20 }],
  ["desaturate", "Desaturate", { saturation: -40 }],
  ["boost_color", "Boost Color", { vibrance: 30, saturation: 10 }],
  ["sharpen", "Sharpen", { clarity: 30 }],
];

export const ADJUST_PRESETS: CatalogItem<{ grade: G }>[] = ADJUST.map(([id, name, grade]) => ({ id, name, category: "adjust", data: { grade } }));

export interface LutData {
  vendor: string;
  logCurve: string;
  gamut: string;
  output: "Rec.709";
}

const LUTS: [string, string, string, string, string][] = [
  ["apple_log_to_rec709", "Apple Log → Rec.709", "Apple", "Apple Log", "Rec.2020"],
  ["apple_log_2_to_rec709", "Apple Log 2 → Rec.709", "Apple", "Apple Log 2", "Apple Wide Gamut"],
  ["sony_slog2_sgamut_to_rec709", "Sony S-Log2 / S-Gamut → Rec.709", "Sony", "S-Log2", "S-Gamut"],
  ["sony_slog2_sgamut3_to_rec709", "Sony S-Log2 / S-Gamut3 → Rec.709", "Sony", "S-Log2", "S-Gamut3"],
  ["sony_slog2_sgamut3cine_to_rec709", "Sony S-Log2 / S-Gamut3.Cine → Rec.709", "Sony", "S-Log2", "S-Gamut3.Cine"],
  ["sony_slog3_sgamut3_to_rec709", "Sony S-Log3 / S-Gamut3 → Rec.709", "Sony", "S-Log3", "S-Gamut3"],
  ["sony_slog3_sgamut3cine_to_rec709", "Sony S-Log3 / S-Gamut3.Cine → Rec.709", "Sony", "S-Log3", "S-Gamut3.Cine"],
  ["canon_clog_to_rec709", "Canon C-Log → Rec.709", "Canon", "C-Log", "Cinema Gamut"],
  ["canon_clog2_to_rec709", "Canon C-Log2 → Rec.709", "Canon", "C-Log2", "Cinema Gamut"],
  ["canon_clog3_to_rec709", "Canon C-Log3 → Rec.709", "Canon", "C-Log3", "Cinema Gamut"],
  ["dji_dlog_to_rec709", "DJI D-Log → Rec.709", "DJI", "D-Log", "D-Gamut"],
  ["dji_dlogm_to_rec709", "DJI D-Log M → Rec.709", "DJI", "D-Log M", "D-Gamut"],
  ["fuji_flog_to_rec709", "Fujifilm F-Log → Rec.709", "Fujifilm", "F-Log", "F-Gamut"],
  ["fuji_flog2_to_rec709", "Fujifilm F-Log2 → Rec.709", "Fujifilm", "F-Log2", "F-Gamut"],
  ["panasonic_vlog_to_rec709", "Panasonic V-Log → Rec.709", "Panasonic", "V-Log", "V-Gamut"],
  ["panasonic_vlogl_to_rec709", "Panasonic V-Log L → Rec.709", "Panasonic", "V-Log L", "V-Gamut"],
];

export const LUTS_CATALOG: CatalogItem<LutData>[] = [
  ...LUTS.map(([id, name, vendor, logCurve, gamut]) => ({ id, name, category: vendor.toLowerCase(), data: { vendor, logCurve, gamut, output: "Rec.709" as const } })),
  { id: "custom", name: "Custom .cube", category: "custom", description: "Pass cubePath with an absolute path to a .cube file", data: { vendor: "custom", logCurve: "custom", gamut: "custom", output: "Rec.709" } },
];

export interface EffectParamDef {
  name: string;
  type: "number" | "boolean" | "color";
  min?: number;
  max?: number;
  default: number | boolean | string;
}

const P = (name: string, min: number, max: number, def: number): EffectParamDef => ({ name, type: "number", min, max, default: def });

const EFFECTS: [string, string, string, EffectParamDef[]][] = [
  ["blur", "Blur", "blur", [P("radius", 0, 100, 20)]],
  ["motion_blur", "Motion Blur", "blur", [P("angle", 0, 360, 0), P("amount", 0, 100, 30)]],
  ["zoom_blur", "Zoom Blur", "blur", [P("amount", 0, 100, 30)]],
  ["tilt_shift", "Tilt Shift", "blur", [P("focus", 0, 1, 0.5), P("width", 0, 1, 0.3)]],
  ["vignette", "Vignette", "light", [P("amount", 0, 100, 40), P("softness", 0, 100, 60)]],
  ["glow", "Glow", "light", [P("threshold", 0, 100, 70), P("radius", 0, 100, 30)]],
  ["light_leak", "Light Leak", "light", [P("hue", 0, 360, 30), P("speed", 0, 10, 1)]],
  ["flash", "Flash", "light", [P("frequency", 0, 20, 2)]],
  ["film_grain", "Film Grain", "texture", [P("amount", 0, 100, 25), P("size", 0, 10, 1.5)]],
  ["vhs", "VHS", "retro", [P("tracking", 0, 100, 30), P("noise", 0, 100, 20)]],
  ["chromatic_aberration", "RGB Split", "glitch", [P("amount", 0, 100, 20), P("angle", 0, 360, 0)]],
  ["glitch", "Glitch", "glitch", [P("amount", 0, 100, 40), P("speed", 0, 10, 3)]],
  ["pixelate", "Pixelate", "stylize", [P("size", 1, 200, 20)]],
  ["posterize", "Posterize", "stylize", [P("levels", 2, 32, 6)]],
  ["halftone", "Halftone", "stylize", [P("dotSize", 1, 50, 8)]],
  ["mirror", "Mirror", "distort", [{ name: "axis", type: "number", min: 0, max: 1, default: 0 }]],
  ["kaleidoscope", "Kaleidoscope", "distort", [P("segments", 2, 16, 6)]],
  ["fisheye", "Fisheye", "distort", [P("amount", 0, 100, 40)]],
  ["shake", "Camera Shake", "motion", [P("amount", 0, 100, 30), P("frequency", 0, 30, 8)]],
  ["zoom_pulse", "Zoom Pulse", "motion", [P("amount", 0, 100, 15), P("frequency", 0, 10, 2)]],
  ["sharpen", "Sharpen", "detail", [P("amount", 0, 100, 40)]],
  ["denoise", "Denoise", "detail", [P("amount", 0, 100, 40)]],
  ["chroma_key", "Green Screen", "key", [{ name: "keyColor", type: "color", default: "#00B140" }, P("similarity", 0, 100, 40), P("smoothness", 0, 100, 10), P("spill", 0, 100, 50)]],
  // Pro Cinematic & Lens (CapCut Pro / Edits)
  ["halation", "Film Halation", "light", [P("threshold", 0, 100, 68), P("amount", 0, 100, 55)]],
  ["bloom_mist", "Pro-Mist Bloom", "light", [P("threshold", 0, 100, 60), P("softness", 0, 100, 50)]],
  ["anamorphic_flare", "Anamorphic Flare", "light", [P("threshold", 0, 100, 75), P("hue", 0, 360, 210)]],
  ["starburst", "Starburst", "light", [P("threshold", 0, 100, 78), P("length", 0, 100, 50)]],
  ["sunbeams", "God Rays", "light", [P("angle", 0, 360, 45), P("amount", 0, 100, 45)]],
  ["color_vignette", "Color Vignette", "light", [{ name: "color", type: "color", default: "#220A1E" }, P("softness", 0, 100, 65)]],
  // Pro Retro & Analog
  ["super_8", "Super 8 Film", "retro", [P("scratches", 0, 100, 40), P("flicker", 0, 100, 35)]],
  ["crt", "CRT Monitor", "retro", [P("curvature", 0, 100, 35), P("scanlines", 0, 100, 55)]],
  ["thermal", "Thermal IR", "retro", [P("contrast", 0, 100, 50)]],
  ["night_vision", "Night Vision", "retro", [P("noise", 0, 100, 35)]],
  ["negative", "X-Ray Negative", "stylize", [P("contrast", 0, 100, 50)]],
  // Pro Stylize, Glitch & Distort
  ["comic", "Comic / Cel", "stylize", [P("levels", 2, 12, 5), P("edge", 0, 100, 65)]],
  ["neon_edges", "Neon Edges", "stylize", [P("hue", 0, 360, 190), P("threshold", 0, 100, 25)]],
  ["duotone", "Duotone", "stylize", [P("shadowHue", 0, 360, 260), P("highlightHue", 0, 360, 42)]],
  ["wave", "Heat Wave", "distort", [P("amount", 0, 100, 30), P("speed", 0, 10, 2.5)]],
  ["swirl", "Swirl", "distort", [P("amount", 0, 100, 45), P("radius", 0, 100, 60)]],
  ["grid_mirror", "Grid Mirror", "distort", [P("tiles", 2, 4, 2)]],
  ["handheld", "Handheld Drift", "motion", [P("amount", 0, 100, 35), P("speed", 0, 5, 1.2)]],
  ["spin_blur", "Radial Spin Blur", "blur", [P("amount", 0, 100, 35)]],
  ["rgb_echo", "RGB Motion Echo", "glitch", [P("amount", 0, 100, 45), P("angle", 0, 360, 0)]],
  ["tv_static", "TV Static", "glitch", [P("amount", 0, 100, 45)]],
  ["datamosh", "Datamosh Blocks", "glitch", [P("amount", 0, 100, 50), P("blockSize", 4, 64, 20)]],
  ["skin_smooth", "Skin Smooth", "detail", [P("amount", 0, 100, 50)]],
  // Subject effects (require tracked subject mask)
  ["outline", "Subject Outline", "subject", [{ name: "color", type: "color", default: "#FFFFFF" }, P("width", 0, 50, 8)]],
  ["subject_glow", "Subject Glow", "subject", [{ name: "color", type: "color", default: "#FFFFFF" }, P("radius", 0, 100, 30)]],
  ["background_blur", "Background Blur", "subject", [P("radius", 0, 100, 40)]],
  ["subject_color_pop", "Subject Color Pop", "subject", [P("saturation", 0, 100, 0)]],
  ["subject_censor", "Subject Mosaic", "subject", [P("size", 4, 80, 24)]],
];

export const EFFECTS_CATALOG: CatalogItem<{ params: EffectParamDef[]; requiresSubjectMask: boolean }>[] = EFFECTS.map(([id, name, category, params]) => ({
  id,
  name,
  category,
  data: { params, requiresSubjectMask: category === "subject" },
}));

const TRANSITIONS: [string, string, string][] = [
  ["dissolve", "Dissolve", "basic"],
  ["fade_black", "Fade Through Black", "basic"],
  ["fade_white", "Fade Through White", "basic"],
  ["slide_left", "Slide Left", "slide"],
  ["slide_right", "Slide Right", "slide"],
  ["slide_up", "Slide Up", "slide"],
  ["slide_down", "Slide Down", "slide"],
  ["push_left", "Push Left", "slide"],
  ["push_up", "Push Up", "slide"],
  ["zoom_in", "Zoom In", "zoom"],
  ["zoom_out", "Zoom Out", "zoom"],
  ["whip_pan", "Whip Pan Left", "motion"],
  ["whip_pan_right", "Whip Pan Right", "motion"],
  ["whip_pan_up", "Whip Pan Up", "motion"],
  ["whip_pan_down", "Whip Pan Down", "motion"],
  ["pull_in", "Pull In Shake", "motion"],
  ["spin", "Spin", "motion"],
  ["rotate_cw", "Rotate CW", "motion"],
  ["rotate_ccw", "Rotate CCW", "motion"],
  ["flip_3d", "3D Flip", "3d"],
  ["cube_3d", "3D Cube", "3d"],
  ["blur_dissolve", "Blur Dissolve", "blur"],
  ["zoom_blur_in", "Zoom Blur In", "zoom"],
  ["zoom_blur_out", "Zoom Blur Out", "zoom"],
  ["flash", "Flash", "light"],
  ["light_leak_wipe", "Light Leak Wipe", "light"],
  ["film_burn", "Film Burn", "light"],
  ["film_roll", "Film Roll", "retro"],
  ["tv_off", "TV Off CRT", "retro"],
  ["glitch", "Glitch", "glitch"],
  ["rgb_split_cut", "RGB Split Cut", "glitch"],
  ["pixel_dissolve", "Pixel Dissolve", "glitch"],
  ["wipe_left", "Wipe Left", "wipe"],
  ["wipe_right", "Wipe Right", "wipe"],
  ["wipe_up", "Wipe Up", "wipe"],
  ["wipe_down", "Wipe Down", "wipe"],
  ["diagonal_wipe", "Diagonal Wipe", "wipe"],
  ["clock_wipe", "Clock Wipe", "wipe"],
  ["barn_door", "Barn Door", "wipe"],
  ["circle_reveal", "Circle Reveal", "wipe"],
  ["iris_close", "Iris Close", "wipe"],
  ["heart_reveal", "Heart Reveal", "wipe"],
];

export const TRANSITIONS_CATALOG: CatalogItem<{ defaultDurationSeconds: number }>[] = [
  { id: "none", name: "None", category: "basic", data: { defaultDurationSeconds: 0 } },
  ...TRANSITIONS.map(([id, name, category]) => ({ id, name, category, data: { defaultDurationSeconds: category === "motion" || id === "flash" ? 0.3 : 0.5 } })),
];

/** Simple original vector stickers (24x24 viewBox SVG paths). */
const STICKERS: [string, string, string, string][] = [
  ["arrow_right", "Arrow Right", "arrows", "M4 11h12.2l-4.6-4.6L13 5l7 7-7 7-1.4-1.4 4.6-4.6H4z"],
  ["arrow_down", "Arrow Down", "arrows", "M11 4v12.2l-4.6-4.6L5 13l7 7 7-7-1.4-1.4-4.6 4.6V4z"],
  ["arrow_curved", "Curved Arrow", "arrows", "M5 18c0-6 4-10 10-10h1.2l-3-3L14.6 3.6 20 9l-5.4 5.4-1.4-1.4 3-3H15c-4.9 0-8 3.1-8 8z"],
  ["circle", "Circle", "shapes", "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16z"],
  ["star", "Star", "shapes", "M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8L12 17.8 5.8 21l1.2-6.8-5-4.9 6.9-1z"],
  ["heart", "Heart", "shapes", "M12 21s-7.5-4.6-10-9.3C.3 8.3 2.4 4 6.3 4 8.6 4 10.4 5.3 12 7.2 13.6 5.3 15.4 4 17.7 4c3.9 0 6 4.3 4.3 7.7C19.5 16.4 12 21 12 21z"],
  ["sparkle", "Sparkle", "shapes", "M12 2c.6 4.8 2.2 6.4 7 7-4.8.6-6.4 2.2-7 7-.6-4.8-2.2-6.4-7-7 4.8-.6 6.4-2.2 7-7z"],
  ["check", "Check", "marks", "M9 16.2l-3.5-3.5L4 14.2l5 5 11-11-1.5-1.5z"],
  ["cross", "Cross", "marks", "M6.4 5L5 6.4 10.6 12 5 17.6 6.4 19l5.6-5.6 5.6 5.6 1.4-1.4-5.6-5.6L19 6.4 17.6 5 12 10.6z"],
  ["exclaim", "Exclamation", "marks", "M11 3h2v12h-2zm0 15h2v3h-2z"],
  ["question", "Question", "marks", "M12 3a5 5 0 0 1 5 5c0 2.5-2 3.4-3 4.4-.6.6-1 1.1-1 2.6h-2c0-2.4.9-3.3 1.8-4.1.9-.8 2.2-1.5 2.2-2.9a3 3 0 0 0-6 0H7a5 5 0 0 1 5-5zm-1 15h2v3h-2z"],
  ["speech", "Speech Bubble", "callouts", "M4 4h16v11H9l-5 4z"],
  ["thought", "Thought Bubble", "callouts", "M12 4c4.4 0 8 2.7 8 6s-3.6 6-8 6c-.8 0-1.6-.1-2.3-.3L6 18l1-3.2C5.2 13.7 4 12 4 10c0-3.3 3.6-6 8-6z"],
  ["burst", "Burst", "callouts", "M12 1l2.2 5.3 5.6-1.6-2.4 5.3 5.1 2.9-5.6 1.8 1 5.7-5-3-3.9 4.3-1-5.7-5.8.4 3.6-4.5L1.6 8.3l5.7-.7z"],
  ["underline", "Underline Swoosh", "doodles", "M2 16c6-3 14-3 20-1l-.4 1.6C15.8 15 8.4 15 2.6 17.6z"],
  ["circle_scribble", "Scribble Circle", "doodles", "M12 4C6 4 3 7.5 3 11s3.5 8 9.5 8S21 15 21 11.5 18 4.5 12.5 4.5l-.1 1.4C17 6 19.5 8.5 19.5 11.5S16.8 17.5 12 17.5 4.5 14 4.5 11 7 5.5 12 5.5z"],
  ["play", "Play Button", "ui", "M8 5v14l11-7z"],
  ["bell", "Bell", "ui", "M12 22a2 2 0 0 0 2-2h-4a2 2 0 0 0 2 2zm6-6V11c0-3.1-1.6-5.6-4.5-6.3V4a1.5 1.5 0 0 0-3 0v.7C7.6 5.4 6 7.9 6 11v5l-2 2v1h16v-1z"],
  ["thumb_up", "Thumbs Up", "ui", "M2 21h4V9H2zm20-11a2 2 0 0 0-2-2h-6.3l1-4.6v-.3c0-.4-.2-.8-.4-1.1L13.2 1 6.6 7.6C6.2 8 6 8.5 6 9v10a2 2 0 0 0 2 2h9c.8 0 1.5-.5 1.8-1.2l3-7.1c.1-.2.2-.5.2-.7z"],
  ["location_pin", "Location Pin", "ui", "M12 2a7 7 0 0 0-7 7c0 5.3 7 13 7 13s7-7.7 7-13a7 7 0 0 0-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"],
  // Expanded pro sticker pack
  ["arrow_up", "Arrow Up", "arrows", "M13 20V7.8l4.6 4.6L19 11l-7-7-7 7 1.4 1.4L11 7.8V20z"],
  ["arrow_left", "Arrow Left", "arrows", "M20 11H7.8l4.6-4.6L11 5l-7 7 7 7 1.4-1.4L7.8 13H20z"],
  ["double_chevron", "Fast Forward", "arrows", "M4 6l6 6-6 6V6zm8 0l6 6-6 6V6z"],
  ["fire", "Flame", "reactions", "M12 2c.5 3.2-1.8 5.4-1.8 8a3.2 3.2 0 0 0 5.6 2c.4-1.2.2-2.6-.3-3.7 2.2 1.8 3.5 4.4 3.5 7A7 7 0 0 1 5 15c0-3.2 2-6.3 4.3-8.5.9-.9 2.2-2.5 2.7-4.5z"],
  ["bolt", "Lightning", "reactions", "M13 2L4 14h6l-1 8 9-12h-6l1-8z"],
  ["crown", "Crown", "reactions", "M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4L3 18z"],
  ["diamond", "Diamond", "shapes", "M12 2l9 9-9 11L3 11l9-9z"],
  ["hexagon", "Hexagon", "shapes", "M12 2l8.6 5v10L12 22l-8.6-5V7L12 2z"],
  ["bracket_frame", "Corner Frame", "frames", "M3 9V3h6v2H5v4H3zm18 0h-2V5h-4V3h6v6zM3 15h2v4h4v2H3v-6zm18 0v6h-6v-2h4v-4h2z"],
  ["rec_dot", "Record Badge", "frames", "M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"],
  ["bookmark", "Bookmark", "ui", "M6 3h12v18l-6-4-6 4V3z"],
  ["share", "Share Arrow", "ui", "M14 5l7 7-7 7v-4c-5 0-8.5 1.6-11 5 1-5 4-10 11-11V5z"],
  ["comment", "Comment", "ui", "M4 4h16v12H8l-4 4V4z"],
  ["send", "Paper Plane", "ui", "M2 21l20-9L2 3v7l14 2-14 2v7z"],
  ["music_note", "Music Note", "ui", "M12 3v10.5A3.5 3.5 0 1 0 14 17V7h5V3h-7z"],
  ["mic", "Microphone", "ui", "M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3zm-6 9a6 6 0 0 0 12 0h-2a4 4 0 0 1-8 0H6zm5 8h2v3h-2z"],
  ["camera", "Camera", "ui", "M4 7h4l2-2h4l2 2h4v12H4V7zm8 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"],
  ["tag", "Price Tag", "callouts", "M3 12V3h9l9 9-9 9-9-9zm5.5-4.5a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z"],
  ["trophy", "Trophy", "reactions", "M7 4h10v4a5 5 0 0 1-4 4.9V16h3v2H8v-2h3v-3.1A5 5 0 0 1 7 8V4zM4 5h3v3H4V5zm13 0h3v3h-3V5z"],
  ["warning", "Warning", "marks", "M12 3L2 20h20L12 3zm1 14h-2v-2h2v2zm0-4h-2V9h2v4z"],
];

export const STICKERS_CATALOG: CatalogItem<{ svgPath: string; viewBox: string; defaultColor: string }>[] = STICKERS.map(([id, name, category, svgPath]) => ({
  id,
  name,
  category,
  data: { svgPath, viewBox: "0 0 24 24", defaultColor: "#FFFFFF" },
}));

export const SHAPES_CATALOG: CatalogItem<{ shape: string; defaultSize: { widthNorm: number; heightNorm: number } }>[] = [
  { id: "rectangle", name: "Rectangle", category: "basic", data: { shape: "rectangle", defaultSize: { widthNorm: 0.6, heightNorm: 0.2 } } },
  { id: "ellipse", name: "Ellipse", category: "basic", data: { shape: "ellipse", defaultSize: { widthNorm: 0.4, heightNorm: 0.225 } } },
  { id: "line", name: "Line", category: "basic", data: { shape: "line", defaultSize: { widthNorm: 0.6, heightNorm: 0.005 } } },
  { id: "scrim", name: "Gradient Scrim", category: "scrim", description: "Full-width gradient for text legibility", data: { shape: "scrim", defaultSize: { widthNorm: 1, heightNorm: 0.4 } } },
];

export const MASK_TYPES_CATALOG: CatalogItem<{ type: string }>[] = [
  { id: "none", name: "None", category: "mask", data: { type: "none" } },
  { id: "rectangle", name: "Rectangle", category: "mask", data: { type: "rectangle" } },
  { id: "ellipse", name: "Circle / Ellipse", category: "mask", data: { type: "ellipse" } },
  { id: "line", name: "Split (Line)", category: "mask", data: { type: "line" } },
  { id: "shutter", name: "Shutter", category: "mask", data: { type: "shutter" } },
  { id: "heart", name: "Heart", category: "mask", data: { type: "heart" } },
  { id: "star", name: "Star", category: "mask", data: { type: "star" } },
  { id: "diamond", name: "Diamond", category: "mask", data: { type: "diamond" } },
  { id: "filmstrip", name: "Filmstrip", category: "mask", data: { type: "filmstrip" } },
];

export interface SplitScreenLayoutData {
  panels: number;
  direction: "vertical" | "horizontal" | "grid" | "pip";
}

export const SPLIT_SCREEN_LAYOUTS: CatalogItem<SplitScreenLayoutData>[] = [
  { id: "stack2", name: "Stack (2 vertical)", category: "layout", data: { panels: 2, direction: "vertical" } },
  { id: "side2", name: "Side by Side (2)", category: "layout", data: { panels: 2, direction: "horizontal" } },
  { id: "stack3", name: "Stack (3 vertical)", category: "layout", data: { panels: 3, direction: "vertical" } },
  { id: "side3", name: "Columns (3)", category: "layout", data: { panels: 3, direction: "horizontal" } },
  { id: "quad4", name: "Quad (2×2)", category: "layout", data: { panels: 4, direction: "grid" } },
  { id: "big_left_2_right", name: "Hero Left + 2 Right", category: "layout", data: { panels: 3, direction: "grid" } },
  { id: "pip_corner", name: "Picture in Picture", category: "layout", data: { panels: 2, direction: "pip" } },
  { id: "split_thirds", name: "Two-Thirds Split", category: "layout", data: { panels: 2, direction: "vertical" } },
];

export interface ClipAnimationData {
  slot: "in" | "out" | "combo";
  defaultDurationSeconds: number;
}

const CLIP_ANIMS: [string, string, "in" | "out" | "combo", number][] = [
  // In
  ["fade_in", "Fade In", "in", 0.4],
  ["zoom_in", "Zoom In", "in", 0.4],
  ["zoom_out_in", "Shrink In", "in", 0.4],
  ["pop_bounce", "Pop Bounce", "in", 0.45],
  ["slide_left", "Slide Left", "in", 0.4],
  ["slide_right", "Slide Right", "in", 0.4],
  ["slide_up", "Slide Up", "in", 0.4],
  ["slide_down", "Slide Down", "in", 0.4],
  ["spin_in", "Spin In", "in", 0.45],
  // Out
  ["fade_out", "Fade Out", "out", 0.4],
  ["zoom_out", "Zoom Out", "out", 0.4],
  ["shrink_pop", "Shrink Pop", "out", 0.4],
  ["slide_out_left", "Slide Out Left", "out", 0.4],
  ["slide_out_right", "Slide Out Right", "out", 0.4],
  ["slide_out_up", "Slide Out Up", "out", 0.4],
  ["slide_out_down", "Slide Out Down", "out", 0.4],
  ["spin_out", "Spin Out", "out", 0.45],
  ["drop_out", "Drop Out", "out", 0.45],
  // Combo (full-clip motion)
  ["pendulum", "Pendulum", "combo", 1.8],
  ["rock_v", "Rock Vertical", "combo", 1.6],
  ["rock_h", "Rock Horizontal", "combo", 1.6],
  ["bounce", "Bounce", "combo", 1.0],
  ["zoom_pulse", "Zoom Pulse", "combo", 1.0],
  ["ken_burns", "Ken Burns Zoom", "combo", 4.0],
  ["wiggle", "Wiggle", "combo", 0.8],
  ["glitch_pulse", "Glitch Pulse", "combo", 0.9],
  ["swing", "Swing", "combo", 1.4],
];

export const CLIP_ANIMATIONS_CATALOG: CatalogItem<ClipAnimationData>[] = CLIP_ANIMS.map(([id, name, slot, defaultDurationSeconds]) => ({
  id,
  name,
  category: slot,
  data: { slot, defaultDurationSeconds },
}));

export interface GeneratorCatalogData {
  defaultDurationSeconds: number;
  widthNorm: number;
  heightNorm: number;
  color1: string;
  color2: string;
  label?: string;
  blendMode?: "normal" | "screen" | "add";
}

const GENERATORS: [string, string, string, GeneratorCatalogData, string][] = [
  ["aurora_mesh", "Aurora Mesh", "background", { defaultDurationSeconds: 5, widthNorm: 1, heightNorm: 1, color1: "#3B1C6E", color2: "#16A085" }, "Animated glowing aurora gradient background"],
  ["bokeh", "Soft Bokeh", "particles", { defaultDurationSeconds: 5, widthNorm: 1, heightNorm: 1, color1: "#FFD27D", color2: "#FF6B9D", blendMode: "screen" }, "Floating glowing bokeh orbs (screen blend)"],
  ["sparkles", "Magic Sparkles", "particles", { defaultDurationSeconds: 4, widthNorm: 1, heightNorm: 1, color1: "#FFFFFF", color2: "#FFE14D", blendMode: "screen" }, "Twinkling star glints overlay"],
  ["snow", "Falling Snow", "particles", { defaultDurationSeconds: 6, widthNorm: 1, heightNorm: 1, color1: "#FFFFFF", color2: "#D8ECFF", blendMode: "screen" }, "Gentle drifting snowfall overlay"],
  ["rain_streaks", "Rain Streaks", "particles", { defaultDurationSeconds: 5, widthNorm: 1, heightNorm: 1, color1: "#C9E4FF", color2: "#6AA8FF", blendMode: "screen" }, "Angled falling rain overlay"],
  ["confetti", "Confetti Burst", "particles", { defaultDurationSeconds: 4, widthNorm: 1, heightNorm: 1, color1: "#FF3B5C", color2: "#FFE14D" }, "Tumbling celebratory confetti shower"],
  ["speed_lines", "Anime Speed Lines", "viral", { defaultDurationSeconds: 2.5, widthNorm: 1, heightNorm: 1, color1: "#FFFFFF", color2: "#FFFFFF", blendMode: "screen" }, "Radial high-energy action speed lines"],
  ["starfield", "Starfield Warp", "background", { defaultDurationSeconds: 5, widthNorm: 1, heightNorm: 1, color1: "#060812", color2: "#FFFFFF" }, "Flying deep-space starfield"],
  ["countdown_3", "Countdown 3-2-1", "creator", { defaultDurationSeconds: 3, widthNorm: 0.45, heightNorm: 0.45, color1: "#FF3B5C", color2: "#FFFFFF" }, "Animated circular 3-2-1 creator countdown"],
  ["progress_bar", "Progress Bar", "creator", { defaultDurationSeconds: 5, widthNorm: 0.92, heightNorm: 0.02, color1: "#FF3B5C", color2: "#FFFFFF33" }, "Smooth progress bar spanning clip duration"],
  ["audio_bars", "Audio Spectrum", "creator", { defaultDurationSeconds: 5, widthNorm: 0.72, heightNorm: 0.16, color1: "#FF3B5C", color2: "#FFB547" }, "Animated pulsing equalizer bars"],
  ["lower_third", "Lower Third", "graphics", { defaultDurationSeconds: 4, widthNorm: 0.72, heightNorm: 0.13, color1: "#FF3B5C", color2: "#FFFFFF", label: "YOUR NAME · CREATOR" }, "Animated accent-bar broadcast lower third"],
  ["cta_subscribe", "Follow / Subscribe", "graphics", { defaultDurationSeconds: 3, widthNorm: 0.56, heightNorm: 0.1, color1: "#FF3B5C", color2: "#FFFFFF", label: "SUBSCRIBE" }, "Animated social call-to-action pill"],
  ["letterbox", "Cinema Letterbox", "cinema", { defaultDurationSeconds: 5, widthNorm: 1, heightNorm: 1, color1: "#000000", color2: "#000000" }, "2.39:1 widescreen cinematic black bars"],
  ["viewfinder_rec", "REC Viewfinder", "cinema", { defaultDurationSeconds: 5, widthNorm: 1, heightNorm: 1, color1: "#FFFFFF", color2: "#FF3B5C", label: "4K 60FPS" }, "Camera HUD brackets with blinking REC dot"],
];

export const GENERATORS_CATALOG: CatalogItem<GeneratorCatalogData>[] = GENERATORS.map(([id, name, category, data, description]) => ({
  id,
  name,
  category,
  description,
  data,
}));

export const BEAT_DENSITIES: CatalogItem<{ beatsPerBar: number }>[] = [
  ["off", 0],
  ["lowest", 0.25],
  ["low", 0.5],
  ["medium", 1],
  ["high", 2],
  ["extreme", 4],
].map(([id, beatsPerBar]) => ({ id: id as string, name: String(id).charAt(0).toUpperCase() + String(id).slice(1), category: "beats", data: { beatsPerBar: beatsPerBar as number } }));

const VIS: ElementType[] = ["video", "image", "text", "caption", "shape", "sticker", "compound"];
const MEDIA: ElementType[] = ["video", "image"];
const SRC: ElementType[] = ["video", "audio"];
const COLORABLE: ElementType[] = ["video", "image", "adjustment", "sticker", "compound"];

/** The 44 inspector tool panels and the element types they apply to. */
const PANELS: [string, string, string, ElementType[], string[]][] = [
  ["transform", "Transform", "layout", VIS, ["setTransform", "getTransform"]],
  ["crop", "Crop", "layout", MEDIA, ["setCrop", "clearCrop"]],
  ["mask", "Mask", "layout", VIS, ["setMask"]],
  ["flip", "Flip", "layout", MEDIA, ["setFlip"]],
  ["opacity", "Opacity", "layout", [...VIS, "adjustment"], ["setOpacity"]],
  ["blend", "Blend", "layout", VIS, ["setBlendMode"]],
  ["splitScreen", "Split Screen", "layout", MEDIA, ["splitScreen"]],
  ["autoReframe", "Auto Reframe", "layout", MEDIA, ["autoReframe"]],
  ["stabilize", "Stabilize", "layout", ["video"], ["stabilizeClip"]],
  ["speed", "Speed", "time", SRC, ["setSpeed"]],
  ["speedCurve", "Speed Ramp", "time", SRC, ["setSpeedCurve"]],
  ["reverse", "Reverse", "time", SRC, ["setReversed"]],
  ["split", "Split", "edit", ["video", "image", "audio", "text", "caption", "shape", "sticker", "adjustment", "compound"], ["split", "splitAt"]],
  ["duplicate", "Duplicate", "edit", ["video", "image", "audio", "text", "caption", "shape", "sticker", "adjustment", "compound"], ["duplicate"]],
  ["delete", "Delete", "edit", ["video", "image", "audio", "text", "caption", "shape", "sticker", "adjustment", "compound"], ["delete"]],
  ["replace", "Replace", "edit", ["video", "image", "audio"], ["replaceElementMedia"]],
  ["keyframeEasing", "Keyframes", "edit", ["video", "image", "audio", "text", "caption", "shape", "sticker", "adjustment", "compound"], ["setTransformKeyframe", "setKeyframeEasing", "removeTransformKeyframe"]],
  ["volume", "Volume", "audio", SRC, ["setSound"]],
  ["voiceEnhance", "Voice Enhance", "audio", SRC, ["setVoiceEnhance"]],
  ["noiseReduction", "Noise Reduction", "audio", SRC, ["setVoiceEnhance"]],
  ["fade", "Fade", "audio", SRC, ["setFade"]],
  ["ducking", "Ducking", "audio", ["audio"], ["setDucking"]],
  ["extractAudio", "Extract Audio", "audio", ["video"], ["extractAudio"]],
  ["beats", "Beats", "audio", ["audio"], ["beatMarkers", "addBeatMarker", "setBeatDensity"]],
  ["adjust", "Adjust", "color", COLORABLE, ["setColorGrade"]],
  ["adjustPresets", "Adjust Presets", "color", COLORABLE, ["setColorGrade"]],
  ["colorWheels", "Color Wheels", "color", COLORABLE, ["setColorWheel"]],
  ["hsl", "HSL", "color", COLORABLE, ["setHSL"]],
  ["curves", "Curves", "color", COLORABLE, ["setCurve"]],
  ["filters", "Filters", "color", COLORABLE, ["applyFilter"]],
  ["lut", "Camera LUT", "color", COLORABLE, ["applyLUT"]],
  ["effects", "Effects", "effects", ["video", "image", "text", "caption", "shape", "sticker", "adjustment", "compound"], ["applyEffect"]],
  ["clipAnimation", "Animate", "effects", VIS, ["setClipAnimation"]],
  ["transitions", "Transitions", "effects", MEDIA, ["addTransition"]],
  ["cutout", "Cutout", "effects", MEDIA, ["trackObject", "addStickerFromCutout"]],
  ["subjectEffect", "Subject Effects", "effects", MEDIA, ["applySubjectEffect"]],
  ["textEdit", "Edit Text", "text", ["text"], ["editText"]],
  ["textStyle", "Text Style", "text", ["text", "caption"], ["setTextStyle"]],
  ["textFont", "Font", "text", ["text", "caption"], ["setTextFont"]],
  ["textAnimation", "Animation", "text", ["text"], ["setTextAnimation"]],
  ["textPreset", "Text Presets", "text", ["text"], ["applyTextPreset"]],
  ["textToSpeech", "Text to Speech", "text", ["text"], ["applyTextToSpeech"]],
  ["captionsTranscript", "Transcript", "captions", ["caption"], ["captions", "editCaption", "splitCaption", "mergeCaptions"]],
  ["captionStyle", "Caption Style", "captions", ["caption"], ["setCaptionStyle", "setCaptionHighlights", "setCaptionHighlightColor"]],
];

export const TOOL_PANELS: CatalogItem<{ appliesTo: ElementType[]; mcpTools: string[] }>[] = PANELS.map(([id, name, category, appliesTo, mcpTools]) => ({
  id,
  name,
  category,
  data: { appliesTo, mcpTools },
}));

export const BLEND_MODES: CatalogItem<{ mode: string }>[] = [
  "normal",
  "multiply",
  "screen",
  "overlay",
  "darken",
  "lighten",
  "colorDodge",
  "colorBurn",
  "softLight",
  "hardLight",
  "difference",
  "add",
].map((m) => ({ id: m, name: m.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()), category: "blend", data: { mode: m } }));
