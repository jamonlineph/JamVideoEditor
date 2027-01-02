import { z } from "zod";
import { HexColor } from "../color.js";
import { TextAnimationSchema, TextStyleSchema, type CaptionElement, type Element } from "../schema.js";
import { EditError } from "../errors.js";
import { resolveCaptionStyle } from "../render/scene.js";
import { assertUnlocked, requireElement } from "../timeline/query.js";
import type { EditContext } from "./context.js";
import { plainClone } from "./elements.js";

/** A look someone saved from a title or a caption. Kept in the workspace, so every project has it. */
export const SavedTextStyleSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1).max(60),
  style: TextStyleSchema,
  /** From a title. */
  animation: TextAnimationSchema.optional(),
  /** From a caption: what only captions have. */
  caption: z
    .object({
      styleId: z.string(),
      overrides: TextStyleSchema.partial(),
      highlightColor: HexColor,
      wordsPerLine: z.number().int().min(1).max(12).optional(),
      linesPerPage: z.number().int().min(1).max(4).optional(),
      highlightWords: z.boolean().optional(),
    })
    .optional(),
});
export type SavedTextStyle = z.infer<typeof SavedTextStyleSchema>;

const LAYOUT = ["wordsPerLine", "linesPerPage", "highlightWords"] as const;
const layoutOf = (from: Pick<CaptionElement, (typeof LAYOUT)[number]>) => Object.fromEntries(LAYOUT.filter((k) => from[k] !== undefined).map((k) => [k, from[k]]));

/** The look of a title or caption, ready to be saved. */
export function savedTextStyle(el: Element, id: string, name: string): SavedTextStyle {
  if (el.type === "text") return plainClone({ id, name, style: el.style, animation: el.animation });
  if (el.type !== "caption") throw new EditError("INVALID_ELEMENT_TYPE", `Element ${el.id} (${el.type}) has no text style`);
  const style = Object.fromEntries(Object.entries(resolveCaptionStyle(el).style).filter(([, value]) => value !== null));
  return plainClone({ id, name, style: TextStyleSchema.parse(style), caption: { styleId: el.styleId, overrides: el.styleOverrides, highlightColor: el.highlightColor, ...layoutOf(el) } });
}

/** Gives titles and captions a saved look. Between the two kinds only the style itself carries over. */
export function applySavedTextStyle(ctx: EditContext, ids: string[], saved: SavedTextStyle) {
  for (const id of ids) {
    const el = requireElement(ctx.draft, id);
    assertUnlocked(ctx.draft, el);
    if (el.type === "text") {
      el.style = plainClone(saved.style);
      delete el.presetId;
      if (saved.animation) el.animation = plainClone(saved.animation);
    } else if (el.type === "caption") {
      if (saved.caption) {
        const { styleId, overrides, highlightColor } = saved.caption;
        for (const key of LAYOUT) delete el[key];
        Object.assign(el, plainClone({ styleId, styleOverrides: overrides, highlightColor, ...layoutOf(saved.caption) }));
      } else el.styleOverrides = plainClone(saved.style);
    } else throw new EditError("INVALID_ELEMENT_TYPE", `Element ${id} (${el.type}) has no text style`);
    ctx.touch(id);
  }
}

/** How captions are laid out. null goes back to what the caption style does. */
export function setCaptionLayout(ctx: EditContext, ids: string[], patch: { wordsPerLine?: number | null; linesPerPage?: number | null; highlightWords?: boolean }) {
  for (const id of ids) {
    const el = requireElement(ctx.draft, id);
    if (el.type !== "caption") throw new EditError("INVALID_ELEMENT_TYPE", `Element ${id} (${el.type}) is not a caption`);
    assertUnlocked(ctx.draft, el);
    for (const key of ["wordsPerLine", "linesPerPage"] as const) {
      const value = patch[key];
      if (value === null) delete el[key];
      else if (value !== undefined) el[key] = value;
    }
    if (patch.highlightWords === true) delete el.highlightWords;
    else if (patch.highlightWords === false) el.highlightWords = false;
    ctx.touch(id);
  }
}
