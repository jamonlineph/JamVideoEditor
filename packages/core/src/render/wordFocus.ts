import type { TextElement } from "../schema.js";

/** Which word of a title an animation is at. */
export interface WordFocus {
  /** word: it has the highlight color. karaoke: the color fills it from the left. box: a box is behind it. single: only it is shown. */
  mode: "word" | "karaoke" | "box" | "single";
  word: number;
  /** karaoke: how much of the word is filled. box: how far the box has come from the word before. 0..1. */
  progress: number;
  color: string;
}

export const FOCUS_MODES: Record<string, WordFocus["mode"]> = { karaoke: "karaoke", word_highlight: "word", highlight_box: "box", speedy: "single" };

/** How long a box takes from one word to the next. */
export const BOX_SLIDE_SECONDS = 0.14;
/** Progress moves in steps, so that a still moment is drawn once and kept. */
const STEPS = 16;
export const stepped = (p: number) => Math.round(Math.max(0, Math.min(1, p)) * STEPS) / STEPS;

export const titleWords = (text: string): string[] => text.split(/\s+/).filter(Boolean);

/** When each word of a title starts: as spoken when it came from a caption, else spread over `seconds`. */
export function titleWordStarts(el: Pick<TextElement, "text" | "wordTimes">, seconds: number): number[] {
  const words = titleWords(el.text);
  return el.wordTimes?.length === words.length ? el.wordTimes : words.map((_, i) => (i * seconds) / words.length);
}

/** The color an animation highlights with when none was chosen: one that stands out on, or behind, these letters. */
export function highlightFor(style: Pick<TextElement["style"], "color" | "gradient">, animationId: string): string {
  const color = style.gradient?.colors[0] ?? style.color;
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  if (FOCUS_MODES[animationId] === "box") return r * 0.3 + g * 0.59 + b * 0.11 > 110 ? "#6C3BFF" : "#FFE14D";
  return r > 200 && g > 170 && b < 150 ? "#FF3B8D" : "#FFE14D";
}

/** The word an animation that started with the title is at; it stays on the last word. Null before the first one. */
export function wordFocus(el: TextElement, mode: WordFocus["mode"], seconds: number, localSeconds: number, color: string): WordFocus | null {
  const starts = titleWordStarts(el, seconds);
  let word = -1;
  for (let i = 0; i < starts.length; i++) if (starts[i] <= localSeconds + 1e-6) word = i;
  // One word at a time: the first one waits on screen.
  if (word < 0 && mode === "single") word = 0;
  if (word < 0) return null;
  const even = seconds / Math.max(1, starts.length);
  const length = Math.max(0.05, (starts[word + 1] ?? starts[word] + (el.wordTimes ? 0.4 : even)) - starts[word]);
  const since = localSeconds - starts[word];
  const progress = mode === "karaoke" ? stepped(since / length) : mode === "box" && word > 0 ? stepped(since / Math.min(BOX_SLIDE_SECONDS, length)) : 1;
  return { mode, word, progress, color };
}
