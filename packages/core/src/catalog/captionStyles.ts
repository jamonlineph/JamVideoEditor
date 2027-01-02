import type { TextStyle } from "../schema.js";
import type { TextRecipe } from "../render/textMotion.js";
import type { CatalogExtras, CatalogItem } from "./types.js";

type S = Partial<TextStyle>;
const W = "#FFFFFF";
const K = "#000000";

export type CaptionMode = "line" | "word" | "karaoke" | "box" | "pop" | "typewriter" | "marker" | "hardcut" | "fade" | "ghost";

/** What some styles draw beyond their mode. */
export interface CaptionLook {
  /** The box behind the spoken word: sizes are fractions of the font size. `slide`: it moves from word to word. */
  box?: { radius: number; padX: number; slide?: boolean };
  /** Color of a word once the marker has passed over it. */
  spokenColor?: string;
  /** Highlight colors in turn, until a person picks one color. */
  palette?: string[];
  lowercase?: boolean;
}

export interface CaptionStyleData {
  mode: CaptionMode;
  maxWords: number;
  highlightColor: string;
  activeWordScale: number;
  style: S;
  /** Moves each word (or its letters) in when it is spoken. */
  motion?: { recipe: TextRecipe; seconds: number };
  look?: CaptionLook;
}

/** [id, name, category, mode, maxWords, highlightColor, style] */
const CAPTIONS: [string, string, string, CaptionMode, number, string, S][] = [
  ["bold", "Bold", "essential", "word", 3, "#FFE14D", { fontFamily: "Helvetica Neue", fontWeight: 900, color: W, strokeColor: K, strokeWidth: 0.12, uppercase: true }],
  ["bold_green", "Bold Green", "essential", "word", 3, "#4BFF7A", { fontFamily: "Helvetica Neue", fontWeight: 900, color: W, strokeColor: K, strokeWidth: 0.12, uppercase: true }],
  ["clean", "Clean", "essential", "line", 6, "#FFFFFF", { fontFamily: "Helvetica Neue", fontWeight: 600, color: W, shadowColor: "#000000AA", shadowBlur: 0.25 }],
  ["clean_box", "Clean Box", "essential", "line", 6, "#FFFFFF", { fontFamily: "Helvetica Neue", fontWeight: 600, color: W, backgroundColor: "#000000B3", backgroundPadding: 0.3, backgroundCornerRadius: 0.2 }],
  ["subtitle", "Subtitle", "essential", "line", 8, "#FFFFFF", { fontFamily: "Helvetica Neue", fontWeight: 500, fontSizeNorm: 0.042, color: W, backgroundColor: "#00000099", backgroundPadding: 0.2 }],
  ["word_highlight", "Word Highlight", "highlight", "word", 3, "#FFE14D", { fontFamily: "Avenir Next", fontWeight: 800, color: W, strokeColor: K, strokeWidth: 0.08 }],
  ["word_highlight_box", "Word Highlight Box", "highlight", "box", 3, "#7C4DFF", { fontFamily: "Avenir Next", fontWeight: 800, color: W, strokeColor: K, strokeWidth: 0.04 }],
  ["word_highlight_box_2", "Word Highlight Box 2", "highlight", "box", 3, "#FF3B5C", { fontFamily: "Helvetica Neue", fontWeight: 900, color: W, uppercase: true }],
  ["word_highlight_box_3", "Word Highlight Box 3", "highlight", "box", 4, "#2EB8FF", { fontFamily: "Futura", fontWeight: 800, color: W }],
  ["karaoke", "Karaoke", "highlight", "karaoke", 5, "#4BFF7A", { fontFamily: "Avenir Next", fontWeight: 800, color: "#FFFFFFAA", strokeColor: K, strokeWidth: 0.06 }],
  ["karaoke_pink", "Karaoke Pink", "highlight", "karaoke", 5, "#FF6FB5", { fontFamily: "Avenir Next", fontWeight: 800, color: "#FFFFFFAA", strokeColor: K, strokeWidth: 0.06 }],
  ["pop", "Pop", "animated", "pop", 2, "#FFE14D", { fontFamily: "Helvetica Neue", fontWeight: 900, color: W, strokeColor: K, strokeWidth: 0.14, uppercase: true, fontSizeNorm: 0.075 }],
  ["pop_single", "Pop Single", "animated", "pop", 1, "#FFE14D", { fontFamily: "Helvetica Neue", fontWeight: 900, color: W, strokeColor: K, strokeWidth: 0.14, uppercase: true, fontSizeNorm: 0.09 }],
  ["bounce", "Bounce", "animated", "pop", 3, "#FF8A5B", { fontFamily: "Avenir Next", fontWeight: 900, color: W, shadowColor: "#000000CC", shadowOffsetY: 0.08 }],
  ["typewriter", "Typewriter", "animated", "typewriter", 6, "#FFFFFF", { fontFamily: "American Typewriter", fontWeight: 400, color: W, backgroundColor: "#00000099", backgroundPadding: 0.25 }],
  ["typewriter_mono", "Terminal", "animated", "typewriter", 6, "#7CFFB2", { fontFamily: "Menlo", fontWeight: 500, color: "#7CFFB2", backgroundColor: "#0B0F0CDD", backgroundPadding: 0.25 }],
  ["neon", "Neon", "glow", "word", 3, "#FF2EC4", { fontFamily: "Avenir Next", fontWeight: 700, color: "#FFD6F5", shadowColor: "#FF2EC4FF", shadowBlur: 0.6 }],
  ["neon_cyan", "Neon Cyan", "glow", "word", 3, "#2EB8FF", { fontFamily: "Avenir Next", fontWeight: 700, color: "#D6F4FF", shadowColor: "#2EB8FFFF", shadowBlur: 0.6 }],
  ["glow_soft", "Soft Glow", "glow", "line", 5, "#FFFFFF", { fontFamily: "Avenir Next", fontWeight: 600, color: W, shadowColor: "#FFFFFF88", shadowBlur: 0.5 }],
  ["serif", "Serif", "elegant", "line", 6, "#FFFFFF", { fontFamily: "Georgia", fontWeight: 400, color: W, shadowColor: "#00000088", shadowBlur: 0.2 }],
  ["serif_italic", "Serif Italic", "elegant", "line", 6, "#F5E6A8", { fontFamily: "Georgia", fontWeight: 400, italic: true, color: W }],
  ["editorial", "Editorial", "elegant", "line", 5, "#FFFFFF", { fontFamily: "Didot", fontWeight: 400, color: W, letterSpacing: 0.03 }],
  ["minimal_lower", "Minimal Lowercase", "minimal", "line", 6, "#FFFFFF", { fontFamily: "Helvetica Neue", fontWeight: 400, color: W, fontSizeNorm: 0.045 }],
  ["minimal_caps", "Minimal Caps", "minimal", "line", 4, "#FFFFFF", { fontFamily: "Futura", fontWeight: 500, color: W, uppercase: true, letterSpacing: 0.12, fontSizeNorm: 0.04 }],
  ["outline", "Outline", "minimal", "word", 3, "#FFFFFF", { fontFamily: "Helvetica Neue", fontWeight: 900, color: "#FFFFFF00", strokeColor: W, strokeWidth: 0.08, uppercase: true }],
  ["comic", "Comic", "fun", "word", 3, "#FF3B5C", { fontFamily: "Chalkboard SE", fontWeight: 700, color: "#111111", backgroundColor: "#FFE14DFF", backgroundPadding: 0.25 }],
  ["bubble", "Bubble", "fun", "pop", 2, "#FF6FB5", { fontFamily: "Chalkboard SE", fontWeight: 700, color: W, strokeColor: "#FF6FB5", strokeWidth: 0.18 }],
  ["marker", "Marker", "fun", "word", 3, "#FFE14D", { fontFamily: "Marker Felt", fontWeight: 700, color: W, strokeColor: "#1A1A1A", strokeWidth: 0.06 }],
  ["handwritten", "Handwritten", "fun", "line", 5, "#FFFFFF", { fontFamily: "Bradley Hand", fontWeight: 700, color: W }],
  ["retro", "Retro", "retro", "word", 3, "#EE4266", { fontFamily: "Futura", fontWeight: 800, color: "#FFD23F", shadowColor: "#EE4266FF", shadowOffsetX: 0.06, shadowOffsetY: 0.06, uppercase: true }],
  ["vhs", "VHS", "retro", "line", 5, "#2EB8FF", { fontFamily: "Courier New", fontWeight: 700, color: W, shadowColor: "#FF2E63CC", shadowOffsetX: 0.04 }],
  ["podcast", "Podcast", "talking", "line", 7, "#FFE14D", { fontFamily: "Avenir Next", fontWeight: 700, color: W, backgroundColor: "#111111CC", backgroundPadding: 0.3, backgroundCornerRadius: 0.25 }],
  ["podcast_highlight", "Podcast Highlight", "talking", "karaoke", 6, "#FFE14D", { fontFamily: "Avenir Next", fontWeight: 700, color: "#FFFFFFB3", backgroundColor: "#111111CC", backgroundPadding: 0.3, backgroundCornerRadius: 0.25 }],
  ["interview", "Interview", "talking", "line", 8, "#FFFFFF", { fontFamily: "Helvetica Neue", fontWeight: 500, color: W, fontSizeNorm: 0.04, shadowColor: "#000000AA", shadowBlur: 0.25 }],
  ["tutorial", "Tutorial", "talking", "word", 4, "#4BFF7A", { fontFamily: "Helvetica Neue", fontWeight: 800, color: W, backgroundColor: "#000000AA", backgroundPadding: 0.2 }],
  ["gaming", "Gaming", "energetic", "pop", 2, "#4BFF2E", { fontFamily: "Impact", fontWeight: 400, color: W, strokeColor: K, strokeWidth: 0.12, uppercase: true, fontSizeNorm: 0.085 }],
  ["hype", "Hype", "energetic", "pop", 2, "#FF3B5C", { fontFamily: "Helvetica Neue", fontWeight: 900, color: "#FFE14D", strokeColor: K, strokeWidth: 0.12, uppercase: true, fontSizeNorm: 0.085 }],
  ["sport", "Sport", "energetic", "word", 3, "#FF8A5B", { fontFamily: "Futura", fontWeight: 900, italic: true, color: W, strokeColor: K, strokeWidth: 0.08, uppercase: true }],
  ["luxury", "Luxury", "elegant", "line", 4, "#E6C47A", { fontFamily: "Didot", fontWeight: 400, color: "#E6C47A", letterSpacing: 0.12, uppercase: true, fontSizeNorm: 0.045 }],
];

/** Caption styles people know by these names from Edits, where ours was already the same. */
const KNOWN: Record<string, CatalogExtras> = {
  word_highlight: { group: "Word Highlight" },
  word_highlight_box: { group: "Word Highlight" },
  word_highlight_box_2: { group: "Word Highlight" },
  word_highlight_box_3: { group: "Word Highlight" },
};

const SHADOW = { shadowColor: "#000000AA", shadowBlur: 0.25 } as const;
const OUTLINE = { strokeColor: K, strokeWidth: 0.1 } as const;
const fade = (unit: TextRecipe["unit"], rise = 0): TextRecipe => ({ unit, envelopes: [{ target: "opacity", from: 0, to: 1 }, ...(rise ? [{ target: "y" as const, from: rise, to: 0 }] : [])] });
const overshoot = (from: number): TextRecipe => ({ unit: "word", envelopes: [{ target: "scale", from, to: 1, easing: "overshoot" }, { target: "opacity", from: 0, to: 1, easing: "easeOut" }] });
/** Upcoming words wait at this opacity. */
const ghost = (from: number, alt?: TextRecipe["alt"]): TextRecipe => ({ unit: "word", ...(alt && { alt }), envelopes: [{ target: "opacity", from, to: 1 }, ...(alt ? [{ target: "alt" as const, from: 1, to: 0 }] : [])] });

type More = Pick<CaptionStyleData, "motion" | "look"> & { activeWordScale?: number; aliases?: string[] };
/** [id, name, group, mode, maxWords, highlightColor, style, more] */
const MORE_CAPTIONS: [string, string, string, CaptionMode, number, string, S, More?][] = [
  ["word_highlight_2", "Word Highlight 2", "Word Highlight", "word", 4, "#FFD54A", { fontFamily: "Playfair Display", fontWeight: 800, color: W, strokeColor: K, strokeWidth: 0.035 }],
  ["word_highlight_3", "Word Highlight 3", "Word Highlight", "word", 3, "#4BFF7A", { fontFamily: "Oswald", fontWeight: 700, color: W, uppercase: true, fontSizeNorm: 0.07, ...SHADOW }, { activeWordScale: 1.25 }],
  ["word_highlight_v3", "Word Highlight V3", "Word Highlight", "word", 7, "#FF9EC7", { fontFamily: "Poppins", fontWeight: 700, color: W, maxWidthNorm: 0.72, lineHeight: 1.2, shadowColor: "#00000099", shadowBlur: 0.4 }, { look: { lowercase: true } }],
  ["word_highlight_box_v2", "Word Highlight Box V2", "Word Highlight", "box", 3, "#00B67A", { fontFamily: "Nunito", fontWeight: 900, color: W, letterSpacing: 0.01, ...SHADOW }, { look: { box: { radius: 1, padX: 0.42 } } }],
  ["word_highlight_box_v3", "Word Highlight Box V3", "Word Highlight", "box", 4, "#E5341D", { fontFamily: "Barlow Condensed", fontWeight: 800, color: W, uppercase: true, fontSizeNorm: 0.07, ...SHADOW }, { look: { box: { radius: 0, padX: 0.16, slide: true } } }],
  ["highlighter", "Highlighter", "Word Highlight", "marker", 5, "#FFF04A", { fontFamily: "Lexend", fontWeight: 700, color: W, lineHeight: 1.3, ...SHADOW }, { look: { spokenColor: "#111111" } }],
  ["short_pop", "Short Pop", "Pop", "pop", 2, "#FFE14D", { fontFamily: "Archivo Black", fontWeight: 400, color: W, fontSizeNorm: 0.08, ...OUTLINE }, { motion: { recipe: overshoot(0.3), seconds: 0.25 }, activeWordScale: 1 }],
  ["short_pop_1", "Short Pop 1", "Pop", "pop", 2, "#FFF3B0", { fontFamily: "Fredoka", fontWeight: 700, color: "#FFD21F", fontSizeNorm: 0.085, strokeColor: "#3A2200", strokeWidth: 0.07 }, { motion: { recipe: overshoot(0.3), seconds: 0.28 }, activeWordScale: 1 }],
  ["short_pop_2", "Short Pop 2", "Pop", "pop", 2, "#FF5A36", { fontFamily: "Bowlby One", fontWeight: 400, color: W, uppercase: true, fontSizeNorm: 0.075, strokeColor: K, strokeWidth: 0.2 }, { motion: { recipe: overshoot(0.4), seconds: 0.22 }, activeWordScale: 1 }],
  ["short_pop_3", "Short Pop 3", "Pop", "pop", 2, "#FFE14D", { fontFamily: "Lilita One", fontWeight: 400, color: W, fontSizeNorm: 0.09, strokeColor: "#1B1036", strokeWidth: 0.1 }, { motion: { recipe: overshoot(0.3), seconds: 0.25 }, activeWordScale: 1, look: { palette: ["#FFE14D", "#FF6FB5", "#4BE3FF", "#7CFF6B"] } }],
  ["short_pop_4", "Short Pop 4", "Pop", "pop", 2, "#8CFFEA", { fontFamily: "Montserrat", fontWeight: 900, italic: true, color: W, uppercase: true, fontSizeNorm: 0.075, shadowColor: "#111111", shadowOffsetX: 0.07, shadowOffsetY: 0.07 }, { motion: { recipe: overshoot(0.4), seconds: 0.22 }, activeWordScale: 1 }],
  ["short_hard_cut", "Short Hard Cut", "Pop", "hardcut", 3, W, { fontFamily: "Inter", fontWeight: 800, color: W, fontSizeNorm: 0.07, ...SHADOW }],
  ["short_hard_cut_1", "Short Hard Cut 1", "Pop", "hardcut", 2, W, { fontFamily: "Anton", fontWeight: 400, color: W, uppercase: true, fontSizeNorm: 0.09, ...OUTLINE }],
  ["short_hard_cut_2", "Short Hard Cut 2", "Pop", "hardcut", 3, W, { fontFamily: "Inter", fontWeight: 800, color: "#111111", backgroundColor: W, backgroundPadding: 0.3, backgroundCornerRadius: 0.1 }],
  ["short_hard_cut_3", "Short Hard Cut 3", "Pop", "hardcut", 1, W, { fontFamily: "Archivo Black", fontWeight: 400, color: W, fontSizeNorm: 0.13, letterSpacing: -0.02, ...SHADOW }],

  ["default", "Default", "Clean", "line", 6, W, { fontFamily: "Inter", fontWeight: 700, color: W, fontSizeNorm: 0.055, shadowColor: "#000000CC", shadowBlur: 0.15, shadowOffsetY: 0.03 }],
  ["simple", "Simple", "Clean", "line", 7, W, { fontFamily: "Inter", fontWeight: 500, color: W, fontSizeNorm: 0.045, shadowColor: "#00000080", shadowBlur: 0.2 }],
  ["simple_2", "Simple 2", "Clean", "line", 7, W, { fontFamily: "Jost", fontWeight: 300, color: W, fontSizeNorm: 0.055, shadowColor: "#00000080", shadowBlur: 0.2 }],
  ["simple_v0", "Simple V0", "Clean", "line", 6, W, { fontFamily: "Work Sans", fontWeight: 500, color: W, fontSizeNorm: 0.034, letterSpacing: 0.18, shadowColor: "#00000080", shadowBlur: 0.2 }],
  ["simple_v1", "Simple V1", "Clean", "line", 8, W, { fontFamily: "Figtree", fontWeight: 600, color: W, fontSizeNorm: 0.05, maxWidthNorm: 0.68, lineHeight: 1.25, shadowColor: "#00000080", shadowBlur: 0.2 }],
  ["simple_v5", "Simple V5", "Clean", "line", 5, W, { fontFamily: "Manrope", fontWeight: 800, color: W, fontSizeNorm: 0.062, letterSpacing: -0.05, shadowColor: "#00000080", shadowBlur: 0.2 }],
  ["simple_v6", "Simple V6", "Clean", "line", 8, W, { fontFamily: "Outfit", fontWeight: 500, color: W, align: "left", maxWidthNorm: 0.68, fontSizeNorm: 0.055, shadowColor: "#00000080", shadowBlur: 0.2 }, { look: { lowercase: true } }],

  ["caption_fade_in", "Fade In", "Soft", "fade", 5, W, { fontFamily: "Quicksand", fontWeight: 700, color: W, ...SHADOW }, { motion: { recipe: fade("word"), seconds: 0.35 } }],
  ["fade_in_2", "Fade In 2", "Soft", "fade", 6, W, { fontFamily: "Quicksand", fontWeight: 600, color: W, ...SHADOW }, { motion: { recipe: fade("line"), seconds: 0.5 } }],
  ["fade_in_v1", "Fade In V1", "Soft", "fade", 5, W, { fontFamily: "Lora", fontWeight: 500, color: W, ...SHADOW }, { motion: { recipe: fade("word"), seconds: 0.4 } }],
  ["fade_in_v2", "Fade In V2", "Soft", "fade", 5, W, { fontFamily: "Raleway", fontWeight: 600, color: W, ...SHADOW }, { motion: { recipe: { ...ghost(0, { blur: 0.14 }) }, seconds: 0.45 } }],
  ["fade_in_v3", "Fade In V3", "Soft", "fade", 6, W, { fontFamily: "Josefin Sans", fontWeight: 400, color: W, letterSpacing: 0.03, ...SHADOW }, { motion: { recipe: { unit: "word", envelopes: [{ target: "opacity", from: 0, to: 1, easing: "easeInOut" }] }, seconds: 1.1 } }],
  ["vertical_fade_in", "Vertical Fade In", "Soft", "fade", 5, W, { fontFamily: "Urbanist", fontWeight: 700, color: W, ...SHADOW }, { motion: { recipe: fade("word", 0.7), seconds: 0.4 } }],
  ["vertical_fade_in_2", "Vertical Fade In 2", "Soft", "fade", 8, W, { fontFamily: "Urbanist", fontWeight: 600, color: W, maxWidthNorm: 0.55, ...SHADOW }, { motion: { recipe: fade("line", 0.8), seconds: 0.5 } }],
  ["soft_lines", "Soft Lines", "Soft", "fade", 10, W, { fontFamily: "Cormorant Garamond", fontWeight: 600, color: "#FFF8EC", fontSizeNorm: 0.065, maxWidthNorm: 0.5, lineHeight: 1.25, align: "left", shadowColor: "#00000088", shadowBlur: 0.3 }, { motion: { recipe: fade("line"), seconds: 0.7 } }],
  ["soft_v1", "Soft V1", "Soft", "line", 6, W, { fontFamily: "Quicksand", fontWeight: 400, color: W, shadowColor: "#00000077", shadowBlur: 0.5, shadowOffsetY: 0.04 }],
  ["soft_v2", "Soft V2", "Soft", "line", 6, "#FFE3C2", { fontFamily: "Playfair Display", fontWeight: 500, italic: true, color: "#FFE3C2", shadowColor: "#3A1E0A88", shadowBlur: 0.4 }],
  ["ghosted_fade_in", "Ghosted fadeIn", "Soft", "ghost", 6, W, { fontFamily: "Outfit", fontWeight: 600, color: W, ...SHADOW }, { motion: { recipe: ghost(0.3), seconds: 0.3 } }],
  ["ghosted_fade_in_2", "Ghosted fadeIn 2", "Soft", "ghost", 6, W, { fontFamily: "Outfit", fontWeight: 600, color: W, ...SHADOW }, { motion: { recipe: ghost(0.6, { blur: 0.16 }), seconds: 0.35 } }],
  ["ghosted_fade_in_3", "Ghosted fadeIn 3", "Soft", "ghost", 5, W, { fontFamily: "Poppins", fontWeight: 900, color: W, uppercase: true, ...SHADOW }, { motion: { recipe: ghost(0.9, { outline: 0.03 }), seconds: 0.3 } }],

  ["typewriter_box", "Typewriter Box", "Typewriter", "typewriter", 8, W, { fontFamily: "Courier Prime", fontWeight: 700, color: "#1C1A17", backgroundColor: "#F4EFE3", backgroundPadding: 0.5, backgroundCornerRadius: 0.06, align: "left", backgroundCard: true, maxWidthNorm: 0.6, lineHeight: 1.25 }, { motion: { recipe: { unit: "letter", share: 0.02, envelopes: [{ target: "opacity", from: 0, to: 1, easing: "linear" }] }, seconds: 0.25 }}],
];

export const CAPTION_STYLES: CatalogItem<CaptionStyleData>[] = CAPTIONS.map(([id, name, category, mode, maxWords, highlightColor, style]) => ({
  id,
  name,
  category,
  ...KNOWN[id],
  data: { mode, maxWords, highlightColor, activeWordScale: mode === "pop" ? 1.15 : 1, style: { fontSizeNorm: 0.06, ...style } },
}));
CAPTION_STYLES.push(
  ...MORE_CAPTIONS.map(([id, name, category, mode, maxWords, highlightColor, style, { aliases, ...more } = {}]) => ({
    id,
    name,
    category,
    ...(aliases && { aliases }),
    data: { mode, maxWords, highlightColor, activeWordScale: 1, style: { fontSizeNorm: 0.06, ...style }, ...more },
  })),
);
