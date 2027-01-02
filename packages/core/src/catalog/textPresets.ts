import type { TextElement, TextStyle } from "../schema.js";
import type { CatalogItem } from "./types.js";

type S = Partial<TextStyle>;
type TextAnimation = TextElement["animation"];
const W = "#FFFFFF";
const K = "#000000";

/** [id, name, category, style] */
const PRESETS: [string, string, string, S][] = [
  ["classic", "Classic", "basic", { fontFamily: "Helvetica Neue", fontWeight: 700, color: W }],
  ["classic_outline", "Classic Outline", "basic", { fontFamily: "Helvetica Neue", fontWeight: 800, color: W, strokeColor: K, strokeWidth: 0.12 }],
  ["clean_light", "Clean Light", "basic", { fontFamily: "Helvetica Neue", fontWeight: 300, color: W, letterSpacing: 0.02 }],
  ["label_black", "Label Black", "label", { fontFamily: "Helvetica Neue", fontWeight: 700, color: W, backgroundColor: "#000000CC", backgroundPadding: 0.3, backgroundCornerRadius: 0.15 }],
  ["label_white", "Label White", "label", { fontFamily: "Helvetica Neue", fontWeight: 700, color: K, backgroundColor: "#FFFFFFEE", backgroundPadding: 0.3, backgroundCornerRadius: 0.15 }],
  ["label_pill", "Pill", "label", { fontFamily: "Avenir Next", fontWeight: 700, color: W, backgroundColor: "#FF3B5CFF", backgroundPadding: 0.35, backgroundCornerRadius: 1 }],
  ["label_tape", "Tape", "label", { fontFamily: "Courier New", fontWeight: 700, color: K, backgroundColor: "#F5E6A8FF", backgroundPadding: 0.25, uppercase: true }],
  ["headline", "Headline", "title", { fontFamily: "Helvetica Neue", fontWeight: 900, fontSizeNorm: 0.09, color: W, uppercase: true, letterSpacing: -0.02 }],
  ["headline_yellow", "Headline Yellow", "title", { fontFamily: "Helvetica Neue", fontWeight: 900, fontSizeNorm: 0.09, color: "#FFE14D", strokeColor: K, strokeWidth: 0.08, uppercase: true }],
  ["impact", "Impact", "title", { fontFamily: "Impact", fontWeight: 400, fontSizeNorm: 0.1, color: W, strokeColor: K, strokeWidth: 0.1, uppercase: true }],
  ["serif_title", "Serif Title", "title", { fontFamily: "Georgia", fontWeight: 700, fontSizeNorm: 0.08, color: W }],
  ["serif_italic", "Serif Italic", "elegant", { fontFamily: "Georgia", fontWeight: 400, italic: true, color: W }],
  ["didot", "Editorial", "elegant", { fontFamily: "Didot", fontWeight: 400, fontSizeNorm: 0.075, color: W, letterSpacing: 0.04 }],
  ["typewriter", "Typewriter", "retro", { fontFamily: "American Typewriter", fontWeight: 400, color: W }],
  ["mono_code", "Mono", "retro", { fontFamily: "Menlo", fontWeight: 500, color: "#7CFFB2", backgroundColor: "#0B0F0CDD", backgroundPadding: 0.3 }],
  ["retro_shadow", "Retro Shadow", "retro", { fontFamily: "Futura", fontWeight: 800, color: "#FFD23F", shadowColor: "#EE4266FF", shadowOffsetX: 0.08, shadowOffsetY: 0.08, uppercase: true }],
  ["neon_pink", "Neon Pink", "neon", { fontFamily: "Avenir Next", fontWeight: 600, color: "#FFD6F5", shadowColor: "#FF2EC4FF", shadowBlur: 0.6 }],
  ["neon_blue", "Neon Blue", "neon", { fontFamily: "Avenir Next", fontWeight: 600, color: "#D6F4FF", shadowColor: "#2EB8FFFF", shadowBlur: 0.6 }],
  ["neon_green", "Neon Green", "neon", { fontFamily: "Avenir Next", fontWeight: 600, color: "#E2FFD6", shadowColor: "#4BFF2EFF", shadowBlur: 0.6 }],
  ["soft_shadow", "Soft Shadow", "basic", { fontFamily: "Avenir Next", fontWeight: 700, color: W, shadowColor: "#00000099", shadowBlur: 0.35, shadowOffsetY: 0.05 }],
  ["handwritten", "Handwritten", "fun", { fontFamily: "Bradley Hand", fontWeight: 700, color: W, fontSizeNorm: 0.075 }],
  ["marker", "Marker", "fun", { fontFamily: "Marker Felt", fontWeight: 700, color: "#FFFFFF", strokeColor: "#1A1A1A", strokeWidth: 0.06 }],
  ["bubble", "Bubble", "fun", { fontFamily: "Chalkboard SE", fontWeight: 700, color: "#FFFFFF", strokeColor: "#FF6FB5", strokeWidth: 0.18 }],
  ["comic", "Comic", "fun", { fontFamily: "Chalkboard SE", fontWeight: 700, color: "#111111", backgroundColor: "#FFE14DFF", backgroundPadding: 0.3, strokeColor: "#111111", strokeWidth: 0.02 }],
  ["sticker_text", "Sticker", "fun", { fontFamily: "Avenir Next", fontWeight: 900, color: "#111111", strokeColor: "#FFFFFF", strokeWidth: 0.25, uppercase: true }],
  ["lower_third", "Lower Third", "info", { fontFamily: "Helvetica Neue", fontWeight: 600, fontSizeNorm: 0.045, color: W, backgroundColor: "#111111CC", backgroundPadding: 0.4, align: "left" }],
  ["name_tag", "Name Tag", "info", { fontFamily: "Avenir Next", fontWeight: 700, fontSizeNorm: 0.045, color: K, backgroundColor: "#FFFFFFFF", backgroundPadding: 0.35, backgroundCornerRadius: 0.3, align: "left" }],
  ["quote", "Quote", "info", { fontFamily: "Georgia", fontWeight: 400, italic: true, fontSizeNorm: 0.055, color: W, lineHeight: 1.35 }],
  ["caption_small", "Small Caption", "info", { fontFamily: "Helvetica Neue", fontWeight: 500, fontSizeNorm: 0.035, color: W, shadowColor: "#000000AA", shadowBlur: 0.2 }],
  ["countdown", "Countdown", "title", { fontFamily: "Futura", fontWeight: 900, fontSizeNorm: 0.16, color: W, strokeColor: K, strokeWidth: 0.05 }],
  ["gradient_sunset", "Sunset", "color", { fontFamily: "Avenir Next", fontWeight: 900, color: "#FF8A5B", shadowColor: "#7A1FA2CC", shadowOffsetY: 0.06, uppercase: true }],
  ["mint_box", "Mint Box", "label", { fontFamily: "Avenir Next", fontWeight: 700, color: "#0E3B2E", backgroundColor: "#B8F5D9FF", backgroundPadding: 0.3, backgroundCornerRadius: 0.4 }],
  ["outline_only", "Outline Only", "basic", { fontFamily: "Helvetica Neue", fontWeight: 900, color: "#FFFFFF00", strokeColor: W, strokeWidth: 0.08, uppercase: true }],
  ["wide_spaced", "Wide Spaced", "elegant", { fontFamily: "Futura", fontWeight: 500, color: W, letterSpacing: 0.35, uppercase: true, fontSizeNorm: 0.045 }],
];

export interface TextPresetData {
  style: S;
  /** Comes with the preset, and leaves with it unless it was changed. */
  animation?: TextAnimation;
  /** The title leans by this many degrees. */
  rotationDegrees?: number;
}

const big = { fontSizeNorm: 0.1, color: W } as const;
const anim = (slot: keyof TextAnimation, id: string, durationSeconds: number): TextAnimation => ({ [slot]: { id, durationSeconds } });
const layer = (color: string, offset: number, blur = 0) => ({ color, blur, offsetX: offset, offsetY: offset });

/** [id, name, group, style, animation, rotation] */
const MORE_PRESETS: [string, string, string, S, TextAnimation?, number?][] = [
  ["super_serious", "Super serious", "Bold", { ...big, fontFamily: "Anton", fontWeight: 400, color: "#0A0A0A", fontSizeNorm: 0.12, uppercase: true, letterSpacing: -0.025, lineHeight: 1, outerStroke: { color: W, width: 0.045 } }],
  ["heavy_metal", "HEAVY METAL", "Bold", { ...big, fontFamily: "Pirata One", fontWeight: 400, fontSizeNorm: 0.14, uppercase: true, letterSpacing: 0.02, color: "#C9D2E0", gradient: { colors: ["#F4F7FB", "#8993A5", "#E3E8F0", "#59616F"], angle: 90 }, texture: { type: "metal", amount: 70 }, strokeColor: "#14161B", strokeWidth: 0.05, shadowColor: "#000000CC", shadowBlur: 0.12, shadowOffsetY: 0.05 }, anim("in", "stamp", 0.5)],
  ["boiling_point", "Boiling point", "Bold", { ...big, fontFamily: "Bowlby One", fontWeight: 400, color: "#FF5A1F", gradient: { colors: ["#FFD23F", "#FF6A13", "#D9121B"], angle: 90 }, strokeColor: "#4A0505", strokeWidth: 0.05, extraShadows: [{ color: "#FF3B00AA", blur: 0.3, offsetX: 0, offsetY: 0 }] }, anim("loop", "heat", 1.2)],
  ["squishy_city", "SQUISHY CITY", "Bold", { ...big, fontFamily: "Chango", fontWeight: 400, uppercase: true, letterSpacing: -0.03, color: "#FF8AD8", gradient: { colors: ["#FFB3E8", "#FF5FC4"], angle: 90 }, texture: { type: "gloss", amount: 70 }, strokeColor: "#6B1B5B", strokeWidth: 0.07 }, anim("in", "landing", 0.8)],

  ["strictly_business", "Strictly business", "Clean", { ...big, fontFamily: "Inter", fontWeight: 600, fontSizeNorm: 0.07, letterSpacing: -0.01, rule: { color: "#FFFFFFCC", width: 0.03 } }, anim("in", "reveal", 0.6)],
  ["book_smart", "Book smart", "Clean", { ...big, fontFamily: "EB Garamond", fontWeight: 500, fontSizeNorm: 0.085, color: "#FBF6EA", leadCaps: true, shadowColor: "#00000080", shadowBlur: 0.2 }, anim("in", "fade_in", 0.6)],
  ["first_draft", "FIRST DRAFT", "Clean", { ...big, fontFamily: "Special Elite", fontWeight: 400, fontSizeNorm: 0.07, uppercase: true, color: "#26231F", backgroundColor: "#F1EADB", backgroundPadding: 0.35, backgroundCornerRadius: 0.02, texture: { type: "grain", amount: 35 } }, { in: { id: "typewriter", durationSeconds: 1, params: { cursor: true } } }],
  ["print_shop", "PRINT SHOP", "Clean", { ...big, fontFamily: "Archivo Black", fontWeight: 400, uppercase: true, letterSpacing: -0.01, color: "#2B4BE0", texture: { type: "grain", amount: 20 }, extraShadows: [layer("#FF4F5E", 0.055), { color: "#FFF7E6", blur: 0.02, offsetX: -0.03, offsetY: -0.03 }] }],
  ["secret_society", "Secret society", "Clean", { ...big, fontFamily: "Cinzel", fontWeight: 600, fontSizeNorm: 0.065, letterSpacing: 0.22, color: "#F2D78F", gradient: { colors: ["#FFF3CC", "#E6BC62", "#FFEBB0"], angle: 60 }, shadowColor: "#000000E6", shadowBlur: 0.25 }, anim("in", "fade_in", 1)],

  ["hot_take", "Hot take", "Playful", { ...big, fontFamily: "Poppins", fontWeight: 900, fontSizeNorm: 0.085, backgroundColor: "#FF3D2E", backgroundPadding: 0.3, backgroundCornerRadius: 0.2, letterSpacing: -0.02 }, anim("in", "snap", 0.3), -5],
  ["pool_party", "POOL PARTY", "Playful", { ...big, fontFamily: "Titan One", fontWeight: 400, uppercase: true, color: "#2FC8F0", gradient: { colors: ["#B6F5FF", "#2FC8F0", "#0A7BD1"], angle: 90 }, texture: { type: "ripple", amount: 75 }, strokeColor: W, strokeWidth: 0.07, shadowColor: "#06457A", shadowOffsetY: 0.07 }, anim("loop", "wave", 1.6)],
  ["slime_time", "SLIME TIME", "Playful", { ...big, fontFamily: "Rammetto One", fontWeight: 400, uppercase: true, color: "#7BE51E", gradient: { colors: ["#D2FF57", "#55C414"], angle: 90 }, texture: { type: "drip", amount: 85 }, strokeColor: "#17400A", strokeWidth: 0.05 }, anim("in", "bounce_in", 0.8)],
  ["bubble_float", "Bubble float", "Playful", { ...big, fontFamily: "Baloo 2", fontWeight: 800, color: "#8FD3FF", gradient: { colors: ["#8AD4FF", "#4796FF", "#8257F5"], angle: 90 }, texture: { type: "gloss", amount: 90 }, strokeColor: W, strokeWidth: 0.06, shadowColor: "#4B5FC877", shadowBlur: 0.2, shadowOffsetY: 0.06 }, anim("loop", "float", 2.5)],
  ["doodle_art", "Doodle art", "Playful", { ...big, fontFamily: "Gloria Hallelujah", fontWeight: 400, color: W, strokeColor: "#1A1A1A", strokeWidth: 0.05, letterTilt: 3 }, anim("loop", "boil", 1)],
  ["roller_rink", "Roller rink", "Playful", { ...big, fontFamily: "Lobster", fontWeight: 400, fontSizeNorm: 0.12, color: "#FFF3DC", strokeColor: "#3B1457", strokeWidth: 0.025, extraShadows: [layer("#FF4F9A", 0.05), layer("#FF9A3D", 0.1), layer("#FFD94A", 0.15)] }, anim("in", "slide_left", 0.5)],
  ["dance_party", "Dance party", "Playful", { ...big, fontFamily: "Luckiest Guy", fontWeight: 400, letterSpacing: 0.02, strokeColor: "#20104A", strokeWidth: 0.07 }, anim("loop", "dance", 1.4)],
  ["vibe_alert", "Vibe alert", "Playful", { ...big, fontFamily: "Inter", fontWeight: 600, fontSizeNorm: 0.055, color: "#16161A", align: "left", backgroundColor: "#FFFFFFF2", backgroundPadding: 0.6, backgroundCornerRadius: 0.55, backgroundCard: true, maxWidthNorm: 0.7 }, anim("in", "slide_down", 0.4)],
  ["fuzzy_logic", "Fuzzy logic", "Playful", { ...big, fontFamily: "Sniglet", fontWeight: 800, color: "#FF9CC7", gradient: { colors: ["#FFC1DC", "#C79BFF"], angle: 20 }, texture: { type: "fuzzy", amount: 90 } }, anim("loop", "wiggle", 1.6)],
  ["hot_glue", "Hot glue", "Playful", { ...big, fontFamily: "Caveat Brush", fontWeight: 400, fontSizeNorm: 0.13, color: "#F6E3B4", gradient: { colors: ["#FFF6DC", "#E8C67E"], angle: 90 }, texture: { type: "gloss", amount: 100 }, strokeColor: "#A9792F", strokeWidth: 0.02, shadowColor: "#00000099", shadowBlur: 0.08, shadowOffsetY: 0.05, letterTilt: 4, letterOffset: 0.03 }],
];

export const TEXT_PRESETS: CatalogItem<TextPresetData>[] = [
  ...PRESETS.map(([id, name, category, style]) => ({ id, name, category, data: { style } })),
  ...MORE_PRESETS.map(([id, name, category, style, animation, rotationDegrees]) => ({ id, name, category, data: { style, ...(animation && { animation }), ...(rotationDegrees && { rotationDegrees }) } })),
];
