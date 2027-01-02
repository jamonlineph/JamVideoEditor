/** What the compositor draws today. Keep in sync with packages/renderer/src/shaders.ts. */
export const RENDER_SUPPORT = {
  effects: ["blur", "vignette", "sharpen", "film_grain", "chromatic_aberration", "pixelate", "posterize", "mirror", "motion_blur", "zoom_blur", "tilt_shift", "glow", "light_leak", "flash", "vhs", "glitch", "halftone", "kaleidoscope", "fisheye", "shake", "zoom_pulse", "denoise", "chroma_key"],
  subjectEffects: "outline, subject_glow and background_blur render once their subject mask is computed (Apple Vision on macOS, ONNX models on other platforms).",
  transitions: ["dissolve", "fade_black", "fade_white", "slide_left", "slide_right", "slide_up", "slide_down", "push_left", "push_up", "zoom_in", "zoom_out", "wipe_left", "circle_reveal", "spin", "blur_dissolve", "glitch", "whip_pan", "flash", "zoom_bounce", "in_and_out", "zoom_shake", "zoom_ripple", "smooth_slide_up", "smooth_slide_down", "smooth_slide_left", "smooth_slide_right", "slide_bounce", "pan_left", "pan_right", "pan_up", "pan_down", "exposure", "flare", "light_wipe", "blink", "flicker", "wipe_up", "wipe_down", "wipe_right", "circle_in", "oval_in", "oval_out", "clock_wipe", "reveal", "cube", "swirl", "checkerboard", "slideshow", "pixel", "datamosh", "morph", "ripple", "rotate_warp", "scanner_horizontal", "scanner_vertical", "pan_around", "horizontal_stretch", "vertical_stretch"],
  transitionFallback: "Unknown transition types render as a dissolve.",
  luts: "Custom .cube LUTs render. Built-in camera LUTs are generated from the vendors' log curves and gamut matrices (Apple Log 2 and D-Log M use the Apple Log and D-Log curves).",
  hdr: "HLG and PQ sources are tone-mapped to SDR (BT.2390, BT.2020 to BT.709) in the compositor, so previews and exports match. Editing proxies are not made for HDR files.",
  fonts: "Fonts imported into the workspace (importFont: .ttf, .otf, .woff, .woff2) render in previews and exports.",
} as const;
