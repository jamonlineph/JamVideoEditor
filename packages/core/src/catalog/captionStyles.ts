import type { TextStyle } from "../schema.js";
import type { TextRecipe } from "../render/textMotion.js";
import type { CatalogItem } from "./types.js";

type S = Partial<TextStyle>;
const W = "#FFFFFF";
const K = "#000000";

export type CaptionMode = "line" | "word" | "karaoke" | "box" | "pop" | "typewriter";

export interface CaptionStyleData {
  mode: CaptionMode;
  maxWords: number;
  highlightColor: string;
  activeWordScale: number;
  style: S;
  /** Moves each word (or its letters) in when it is spoken. */
  motion?: { recipe: TextRecipe; seconds: number };
}

/** [id, name, category, mode, maxWords, highlightColor, style] — 39 original caption styles. */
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

export const CAPTION_STYLES: CatalogItem<CaptionStyleData>[] = CAPTIONS.map(([id, name, category, mode, maxWords, highlightColor, style]) => ({
  id,
  name,
  category,
  data: { mode, maxWords, highlightColor, activeWordScale: mode === "pop" ? 1.15 : 1, style: { fontSizeNorm: 0.06, ...style } },
}));
