import { evaluateEnvelope, type Envelope } from "./recipes.js";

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
  envelopes: (Omit<Envelope, "mode" | "target" | "seconds"> & { target: "x" | "y" | "scaleX" | "scaleY" | "scale" | "rotation" | "opacity" })[];
}

/** A recipe at one moment of an element. */
export interface TextMotion {
  recipe: TextRecipe;
  slot: "in" | "out" | "loop";
  seconds: number;
  localSeconds: number;
  durationSeconds: number;
}

export interface PieceState { x: number; y: number; scaleX: number; scaleY: number; rotation: number; opacity: number }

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

/** Where piece `index` of `count` is. `startSeconds`: when its word is spoken, for captions. */
export function pieceState(motions: TextMotion[], index: number, count: number, startSeconds = 0): PieceState {
  const state: PieceState = { x: 0, y: 0, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1 };
  for (const { recipe, slot, seconds, localSeconds, durationSeconds } of motions) {
    const rank = pieceOrder(recipe.order, count)[index];
    const own = count > 1 ? seconds * Math.max(0.01, Math.min(1, recipe.share ?? 0.4)) : seconds;
    const delay = count > 1 ? ((seconds - own) * rank) / (count - 1) : 0;
    const clock =
      slot === "in"
        ? { localSeconds: localSeconds - startSeconds - delay, durationSeconds: Infinity }
        : slot === "out"
          ? { localSeconds: localSeconds - (durationSeconds - seconds) - delay, durationSeconds: own }
          : { localSeconds: localSeconds - rank * seconds * (recipe.lag ?? 0.1), durationSeconds };
    for (const e of recipe.envelopes) {
      const value = evaluateEnvelope({ ...e, target: "x", mode: slot, seconds: slot === "loop" ? seconds : own }, clock, 1);
      if (e.target === "x" || e.target === "y" || e.target === "rotation") state[e.target] += value;
      else if (e.target === "opacity") state.opacity *= Math.max(0, Math.min(1, value));
      else {
        if (e.target !== "scaleY") state.scaleX *= value;
        if (e.target !== "scaleX") state.scaleY *= value;
      }
    }
  }
  return state;
}

/** Furthest a piece gets from its place, in font sizes: the room to leave around the text. */
export function motionReach(motions: TextMotion[]): number {
  let reach = 0;
  for (const { recipe } of motions)
    for (const e of recipe.envelopes) {
      const most = Math.max(Math.abs(e.from), Math.abs(e.to));
      reach += e.target === "x" || e.target === "y" ? most * 1.3 : e.target === "opacity" ? 0 : e.target === "rotation" ? 0.5 : Math.max(0.3, most - 1);
    }
  return reach;
}
