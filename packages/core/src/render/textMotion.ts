import { evaluateEnvelope, type Envelope } from "./recipes.js";
import { steady } from "./textBlocks.js";

/**
 * Text that moves in pieces: letters, words or lines, each starting a little after the one before.
 * The renderer draws the text once, cuts it into pieces and asks here where each one is.
 */
export interface TextRecipe {
  unit: "letter" | "word" | "line";
  /** Which piece goes first; random is the same every time. Default forward. */
  order?: "forward" | "backward" | "center" | "random";
  /** In and out: the part of the animation's length one piece takes; the rest spreads the starts. Default 0.4. */
  share?: number;
  /** Loop: how far each piece is behind the one before, as a part of the loop. Default 0.1. */
  lag?: number;
  /** x and y are fractions of the font size. In: `from` where it starts, `to` at rest. Out: `from` at rest. */
  envelopes: (Omit<Envelope, "mode" | "target" | "seconds"> & { target: "x" | "y" | "scaleX" | "scaleY" | "scale" | "rotation" | "opacity" | "alt" })[];
  /**
   * A second look of every piece, shown as much as the `alt` envelope says. `colors`: other colors in turn
   * ("highlight" is the animation's own color). `blur` and `outline`: fractions of the font size.
   * `stars`: the letters with specks of light in other places.
   */
  alt?: { colors: string[] } | { blur: number } | { outline: number } | { stars: true };
  /** Every second piece or so turns and moves sideways the other way. */
  scatter?: boolean;
  /** Loop: movement that envelopes cannot describe. `turns` counts loops since the start. */
  move?: (turns: number, index: number) => Partial<PieceState>;
  /** Furthest `move` goes, in font sizes. */
  reach?: number;
}

/** A recipe at one moment of an element. */
export interface TextMotion {
  recipe: TextRecipe;
  slot: "in" | "out" | "loop";
  seconds: number;
  localSeconds: number;
  durationSeconds: number;
  /** The color "highlight" stands for. */
  color?: string;
  /** In, by words: when each word starts, instead of spreading them evenly. */
  starts?: number[];
}

export interface PieceState { x: number; y: number; scaleX: number; scaleY: number; rotation: number; opacity: number; alt: number }

/** Longest entry of one word that starts when it is spoken. */
export const SPOKEN_WORD_SECONDS = 0.3;

/**
 * Recipes by animation id. The `pass.` ones are building blocks for catalog animations; they are
 * drawn and checked in the look gallery.
 */
export const TEXT_RECIPES: Record<string, TextRecipe> = {
  "pass.letters_rise": { unit: "letter", envelopes: [{ target: "y", from: 0.7, to: 0, easing: "overshoot" }, { target: "opacity", from: 0, to: 1 }] },
  "pass.letters_spin": { unit: "letter", order: "center", envelopes: [{ target: "rotation", from: -90, to: 0 }, { target: "scale", from: 0, to: 1, easing: "overshoot" }] },
  "pass.words_pop": { unit: "word", envelopes: [{ target: "scale", from: 0, to: 1, easing: "spring" }, { target: "opacity", from: 0, to: 1 }] },
  "pass.lines_slide": { unit: "line", share: 0.6, envelopes: [{ target: "x", from: -2, to: 0 }, { target: "opacity", from: 0, to: 1 }] },
  "pass.letters_fall": { unit: "letter", order: "random", share: 0.5, envelopes: [{ target: "y", from: 0, to: 2, easing: "easeIn" }, { target: "rotation", from: 0, to: 70, easing: "easeIn" }, { target: "opacity", from: 1, to: 0, easing: "easeIn" }] },
  "pass.letters_wave": { unit: "letter", lag: 0.08, envelopes: [{ target: "y", from: 0.18, to: -0.18 }] },
  jump_up: { unit: "letter", share: 0.5, envelopes: [{ target: "y", from: 1.3, to: 0, easing: "spring" }, { target: "scaleY", from: 0.3, to: 1, easing: "spring" }, { target: "opacity", from: 0, to: 1 }] },
  fall_apart: { unit: "letter", order: "random", share: 0.6, scatter: true, envelopes: [{ target: "y", from: 0, to: 5, easing: "easeIn" }, { target: "x", from: 0, to: 0.9, easing: "easeIn" }, { target: "rotation", from: 0, to: 160, easing: "easeIn" }, { target: "opacity", from: 1, to: 0, easing: "easeIn" }] },
  wave_out: { unit: "letter", share: 0.5, envelopes: [{ target: "y", from: 0, to: -1.1, easing: "spring" }, { target: "opacity", from: 1, to: 0, easing: "easeIn" }] },
  wave: { unit: "letter", lag: 0.07, envelopes: [{ target: "y", from: 0.2, to: -0.2 }] },
  emphasize: { unit: "letter", lag: 0.03, alt: { colors: ["highlight"] }, envelopes: [{ target: "alt", from: 0, to: 1, pulse: 16 }] },
  step_by_step: { unit: "word", share: 0.3, envelopes: [{ target: "y", from: 0.5, to: 0, easing: "overshoot" }, { target: "scale", from: 0.7, to: 1, easing: "overshoot" }, { target: "opacity", from: 0, to: 1 }] },
  headline: { unit: "word", share: 0.25, envelopes: [{ target: "scale", from: 2.4, to: 1, easing: "easeOut" }, { target: "opacity", from: 0, to: 1, easing: "easeOut" }] },
  shine: { unit: "letter", lag: 0.035, alt: { colors: ["#FFFFFF"] }, envelopes: [{ target: "alt", from: 0, to: 0.85, pulse: 30 }, { target: "scale", from: 1, to: 1.08, pulse: 30 }] },
  twinkle: { unit: "letter", lag: 0.37, alt: { stars: true }, envelopes: [{ target: "alt", from: 0, to: 1, pulse: 1 }, { target: "opacity", from: 1, to: 0.7, pulse: 4 }] },
  boil: { unit: "letter", lag: 0, envelopes: [], reach: 0.1, move: (turns, i) => ({ x: 0.035 * (steady(Math.floor(turns * 8 + 1e-6), i * 3) - 0.5), y: 0.05 * (steady(Math.floor(turns * 8 + 1e-6), i * 3 + 1) - 0.5), rotation: 7 * (steady(Math.floor(turns * 8 + 1e-6), i * 3 + 2) - 0.5) }) },
  heat: { unit: "letter", lag: 0, envelopes: [], reach: 0.2, move: (turns, i) => ({ x: 0.03 * Math.sin(2 * Math.PI * turns + i * 1.7), y: 0.05 * Math.sin(4 * Math.PI * turns + i * 0.9), scaleY: 1 + 0.1 * Math.sin(2 * Math.PI * turns + i * 1.1), rotation: 2.5 * Math.sin(2 * Math.PI * turns + i * 2.3) }) },
  dance: { unit: "letter", lag: 0.12, alt: { colors: ["#FF3B8D", "#2EE6FF", "#FFE14D", "#7CFF4D", "#FF8A2E"] }, envelopes: [{ target: "y", from: 0, to: -0.28, pulse: 5 }, { target: "alt", from: 0, to: 1, pulse: 1 }] },
};

const orders = new Map<string, number[]>();

/** Place in the queue of each of `count` pieces, 0 first. */
export function pieceOrder(order: TextRecipe["order"], count: number): number[] {
  const key = `${order}:${count}`;
  let ranks = orders.get(key);
  if (ranks) return ranks;
  const indexes = Array.from({ length: count }, (_, i) => i);
  if (order === "backward") indexes.reverse();
  else if (order === "center") indexes.sort((a, b) => Math.abs(a - (count - 1) / 2) - Math.abs(b - (count - 1) / 2) || a - b);
  else if (order === "random") {
    // A fixed shuffle: preview and export must agree.
    let seed = 0x9e3779b9;
    for (let i = count - 1; i > 0; i--) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const j = Math.floor((seed / 2 ** 32) * (i + 1));
      [indexes[i], indexes[j]] = [indexes[j], indexes[i]];
    }
  }
  ranks = new Array<number>(count);
  indexes.forEach((piece, rank) => (ranks![piece] = rank));
  if (orders.size > 200) orders.clear();
  orders.set(key, ranks);
  return ranks;
}

/** A piece's place among those of each unit, `[index, count]`: a letter also moves with its word and line. */
export type PiecePlace = Record<TextRecipe["unit"], readonly [number, number]>;

/** Where piece `at` of `total` is. `startSeconds`: when its word is spoken, for captions. */
export function pieceState(motions: TextMotion[], at: number | PiecePlace, total: number, startSeconds = 0): PieceState {
  const state: PieceState = { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, alt: 0 };
  for (const { recipe, slot, seconds, localSeconds, durationSeconds, starts } of motions) {
    const [index, count] = typeof at === "number" ? [at, total] : at[recipe.unit];
    const rank = pieceOrder(recipe.order, count)[index];
    const spoken = slot === "in" && starts && starts[index] !== undefined;
    const own = spoken ? SPOKEN_WORD_SECONDS : count > 1 ? seconds * Math.max(0.01, Math.min(1, recipe.share ?? 0.4)) : seconds;
    const delay = spoken ? starts[index] : count > 1 ? ((seconds - own) * rank) / (count - 1) : 0;
    const side = recipe.scatter && steady(index, 7) < 0.5 ? -1 : 1;
    const clock =
      slot === "in"
        ? { localSeconds: localSeconds - startSeconds - delay, durationSeconds: Infinity }
        : slot === "out"
          ? { localSeconds: localSeconds - (durationSeconds - seconds) - delay, durationSeconds: own }
          : { localSeconds: localSeconds - rank * seconds * (recipe.lag ?? 0.1), durationSeconds };
    for (const e of recipe.envelopes) {
      const value = evaluateEnvelope({ ...e, target: "x", mode: slot, seconds: slot === "loop" ? seconds : own }, clock, 1);
      if (e.target === "y") state.y += value;
      else if (e.target === "x" || e.target === "rotation") state[e.target] += value * side;
      else if (e.target === "alt") state.alt = Math.max(state.alt, Math.min(1, value));
      else if (e.target === "opacity") state.opacity *= Math.max(0, Math.min(1, value));
      else {
        if (e.target !== "scaleY") state.scaleX *= value;
        if (e.target !== "scaleX") state.scaleY *= value;
      }
    }
    if (recipe.move) {
      const moved = recipe.move(localSeconds / seconds, index);
      state.x += moved.x ?? 0;
      state.y += moved.y ?? 0;
      state.rotation += moved.rotation ?? 0;
      state.scaleX *= moved.scaleX ?? 1;
      state.scaleY *= moved.scaleY ?? 1;
    }
  }
  return state;
}

/** Furthest a piece gets from its place, in font sizes: the room to leave around the text. */
export function motionReach(motions: TextMotion[]): number {
  let reach = 0;
  for (const { recipe } of motions) {
    reach += recipe.reach ?? 0;
    for (const e of recipe.envelopes) {
      if (e.target === "alt") continue;
      const most = Math.max(Math.abs(e.from), Math.abs(e.to));
      reach += e.target === "x" || e.target === "y" ? most * 1.3 : e.target === "opacity" ? 0 : e.target === "rotation" ? 0.5 : Math.max(0.3, most - 1);
    }
  }
  return reach;
}
