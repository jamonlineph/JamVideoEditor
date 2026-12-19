/** What the compositor draws today. Keep in sync with packages/renderer/src/shaders.ts. */
export const RENDER_SUPPORT = {
  effects: [
    "blur", "vignette", "sharpen", "film_grain", "chromatic_aberration", "pixelate", "posterize", "mirror",
    "motion_blur", "zoom_blur", "tilt_shift", "glow", "light_leak", "flash", "vhs", "glitch", "halftone",
    "kaleidoscope", "fisheye", "shake", "zoom_pulse", "denoise", "chroma_key",
    "halation", "bloom_mist", "anamorphic_flare", "starburst", "sunbeams", "color_vignette",
    "super_8", "crt", "thermal", "night_vision", "negative",
    "comic", "neon_edges", "duotone", "wave", "swirl", "grid_mirror", "handheld",
    "spin_blur", "rgb_echo", "tv_static", "datamosh", "skin_smooth",
  ],
  subjectEffects: "outline, subject_glow, background_blur, subject_color_pop, and subject_censor render once their subject mask is computed (Apple Vision on macOS, ONNX models on other platforms).",
  transitions: [
    "dissolve", "fade_black", "fade_white", "slide_left", "slide_right", "slide_up", "slide_down",
    "push_left", "push_up", "zoom_in", "zoom_out", "wipe_left", "wipe_right", "wipe_up", "wipe_down",
    "diagonal_wipe", "clock_wipe", "barn_door", "circle_reveal", "iris_close", "heart_reveal",
    "spin", "rotate_cw", "rotate_ccw", "flip_3d", "cube_3d", "blur_dissolve", "zoom_blur_in", "zoom_blur_out",
    "pull_in", "glitch", "rgb_split_cut", "pixel_dissolve", "whip_pan", "whip_pan_right", "whip_pan_up", "whip_pan_down",
    "flash", "light_leak_wipe", "film_burn", "film_roll", "tv_off",
  ],
  transitionFallback: "Unknown transition types render as a dissolve.",
  luts: "Custom .cube LUTs render. Built-in camera LUTs are generated from the vendors' log curves and gamut matrices (Apple Log 2 and D-Log M use the Apple Log and D-Log curves).",
  hdr: "HLG and PQ sources are tone-mapped to SDR (BT.2390, BT.2020 to BT.709) in the compositor, so previews and exports match. Editing proxies are not made for HDR files.",
  fonts: "Fonts imported into the workspace (importFont: .ttf, .otf, .woff, .woff2) render in previews and exports.",
} as const;
