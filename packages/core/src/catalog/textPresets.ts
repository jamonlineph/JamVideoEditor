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

  ["gala", "GALA", "Mood", { ...big, fontFamily: "Bodoni Moda", fontWeight: 700, fontSizeNorm: 0.1, uppercase: true, letterSpacing: 0.08, color: "#F0D68A", gradient: { colors: ["#FFF4CF", "#DDB65C", "#FFF0C0", "#B98A34"], angle: 75 }, shadowColor: "#000000D9", shadowBlur: 0.25, shadowOffsetY: 0.03 }, anim("loop", "shine", 3)],
  ["jazz_club", "Jazz club", "Mood", { ...big, fontFamily: "Limelight", fontWeight: 400, fontSizeNorm: 0.11, color: "#FFE2B0", gradient: { colors: ["#FFF1D6", "#F2AE5B"], angle: 90 }, shadowColor: "#1A0B05E6", shadowBlur: 0.1, shadowOffsetY: 0.05, extraShadows: [{ color: "#FF8A2E99", blur: 0.6, offsetX: 0, offsetY: 0 }], rule: { color: "#F2AE5B", width: 0.025 } }, anim("in", "fade_in", 1.2)],
  ["starry_nights", "Starry nights", "Mood", { ...big, fontFamily: "Abril Fatface", fontWeight: 400, fontSizeNorm: 0.13, color: "#2A2F7A", gradient: { colors: ["#1B1F5E", "#4B3FA6", "#8A5CC8"], angle: 90 }, texture: { type: "stars", amount: 100 }, strokeColor: "#DDE4FF", strokeWidth: 0.018, shadowColor: "#8FA2FFB0", shadowBlur: 0.35 }, anim("loop", "twinkle", 1.8)],
  ["epic_fable", "EPIC FABLE", "Mood", { ...big, fontFamily: "Cinzel", fontWeight: 800, fontSizeNorm: 0.1, uppercase: true, letterSpacing: 0.08, color: "#E9DFC8", gradient: { colors: ["#FFF8E6", "#DCCB9F"], angle: 90 }, texture: { type: "bevel", amount: 75 }, shadowColor: "#000000F2", shadowBlur: 0.2, shadowOffsetY: 0.05 }, anim("loop", "slow_push", 3)],
  ["retro_future", "Retro future", "Mood", { ...big, fontFamily: "Orbitron", fontWeight: 900, fontSizeNorm: 0.095, color: "#B9F0FF", gradient: { colors: ["#1E5BFF", "#E9FCFF", "#FF3FC8", "#FFD2F1"], angle: 90 }, texture: { type: "scanlines", amount: 45 }, strokeColor: "#1A0B3D", strokeWidth: 0.04, outerStroke: { color: "#7DF3FF", width: 0.014 }, extraShadows: [{ color: "#FF3FC8AA", blur: 0.45, offsetX: 0, offsetY: 0 }] }, anim("in", "zoom_bounce", 0.7)],
  ["sunday_morning", "SUNDAY MORNING", "Mood", { ...big, fontFamily: "DM Serif Display", fontWeight: 400, fontSizeNorm: 0.095, uppercase: true, letterSpacing: 0.03, color: "#FFF3DA", shadowColor: "#7A4A1EB0", shadowBlur: 0.22, extraShadows: [{ color: "#FFC98CCC", blur: 0.7, offsetX: 0, offsetY: 0 }] }, anim("in", "fade_in", 1.4)],
  ["late_night_jam", "LATE NIGHT JAM", "Mood", { ...big, fontFamily: "Monoton", fontWeight: 400, fontSizeNorm: 0.11, uppercase: true, color: "#FFE6F8", shadowColor: "#FF2EA6", shadowBlur: 0.18, extraShadows: [{ color: "#FF2EA6", blur: 0.5, offsetX: 0, offsetY: 0 }, { color: "#7A2EFFCC", blur: 0.95, offsetX: 0, offsetY: 0 }] }, anim("loop", "neon_flicker", 2.5)],
  ["screen_flicker", "Screen flicker", "Mood", { ...big, fontFamily: "VT323", fontWeight: 400, fontSizeNorm: 0.15, color: "#9CFFB8", texture: { type: "scanlines", amount: 70 }, shadowColor: "#19FF6ACC", shadowBlur: 0.25, extraShadows: [{ color: "#0A6B3699", blur: 0.7, offsetX: 0, offsetY: 0 }, { color: "#03170AE6", blur: 0.08, offsetX: 0, offsetY: 0 }] }, anim("loop", "neon_flicker", 1.5)],

  ["valentines_day", "Valentine's day", "Seasonal", { ...big, fontFamily: "Great Vibes", fontWeight: 400, fontSizeNorm: 0.16, color: "#FFD1E0", gradient: { colors: ["#FFE8F0", "#FF8FB3"], angle: 90 }, strokeColor: "#C2185B", strokeWidth: 0.022, shadowColor: "#8E0F3F99", shadowBlur: 0.12, shadowOffsetY: 0.03, accents: { type: "hearts", color: "#FF3B6F" } }, anim("in", "reveal", 1)],
  ["princess_treatment", "Princess treatment", "Seasonal", { ...big, fontFamily: "Satisfy", fontWeight: 400, fontSizeNorm: 0.14, color: "#FFC9E6", gradient: { colors: ["#FFF0FA", "#FFB3DC", "#D9B8FF"], angle: 80 }, texture: { type: "gloss", amount: 80 }, strokeColor: "#B0578F", strokeWidth: 0.03, shadowColor: "#FFB3DCB0", shadowBlur: 0.35, accents: { type: "sparkles", color: "#FFF6D6" } }, anim("in", "fade_in", 0.8)],
  ["glowing_heart", "Glowing heart", "Seasonal", { ...big, fontFamily: "Pacifico", fontWeight: 400, fontSizeNorm: 0.12, color: "#FFEDED", shadowColor: "#FF1F3D", shadowBlur: 0.3, extraShadows: [{ color: "#FF1F3DB0", blur: 0.8, offsetX: 0, offsetY: 0 }], accents: { type: "hearts", color: "#FF2E4D" } }, anim("loop", "glow_pulse", 1.6)],
  ["flower_power", "Flower power", "Seasonal", { ...big, fontFamily: "Shrikhand", fontWeight: 400, fontSizeNorm: 0.13, color: "#FF7A2F", strokeColor: "#FFF3D6", strokeWidth: 0.045, extraShadows: [layer("#FF4F93", 0.07), layer("#FFC52E", 0.13)], accents: { type: "flowers", color: "#FFF8EA" } }, anim("in", "pop_in", 0.5)],
  ["spooky_nights", "SPOOKY NIGHTS", "Seasonal", { ...big, fontFamily: "Creepster", fontWeight: 400, fontSizeNorm: 0.14, uppercase: true, letterSpacing: 0.03, color: "#FF7A12", gradient: { colors: ["#FFB02E", "#FF5A0A", "#A62300"], angle: 90 }, strokeColor: "#160A1E", strokeWidth: 0.045, extraShadows: [{ color: "#8C5CD6B0", blur: 0.5, offsetX: 0, offsetY: 0.12 }, { color: "#B8F0A066", blur: 0.9, offsetX: 0, offsetY: 0.3 }] }, anim("loop", "float", 3)],
  ["bronze_medal", "Bronze medal", "Seasonal", { ...big, fontFamily: "Alfa Slab One", fontWeight: 400, fontSizeNorm: 0.11, color: "#C77B3B", gradient: { colors: ["#F6C79A", "#B9692B", "#E9A56B", "#7A3E14"], angle: 80 }, texture: { type: "bevel", amount: 100 }, strokeColor: "#3D1C08", strokeWidth: 0.03, shadowColor: "#00000099", shadowBlur: 0.1, shadowOffsetY: 0.05 }, anim("loop", "shine", 2.8)],

  ["movie_poster", "Movie Poster", "Promo", { ...big, fontFamily: "Staatliches", fontWeight: 400, fontSizeNorm: 0.17, uppercase: true, letterSpacing: 0.05, lineHeight: 1, color: "#F4D9B0", gradient: { colors: ["#FFF2D8", "#F0A950", "#DB4A2E"], angle: 90 }, texture: { type: "grain", amount: 30 }, shadowColor: "#000000F2", shadowBlur: 0.18, shadowOffsetY: 0.05, extraShadows: [{ color: "#FF5A1F80", blur: 0.8, offsetX: 0, offsetY: 0 }] }, anim("loop", "slow_push", 3)],
];

export const TEXT_PRESETS: CatalogItem<TextPresetData>[] = [
  ...PRESETS.map(([id, name, category, style]) => ({ id, name, category, data: { style } })),
  ...MORE_PRESETS.map(([id, name, category, style, animation, rotationDegrees]) => ({ id, name, category, ...(id === "movie_poster" && { tags: ["film", "king", "cinema"] }), data: { style, ...(animation && { animation }), ...(rotationDegrees && { rotationDegrees }) } })),
];
