import { EditError } from "../errors.js";
import { mainTrack } from "../timeline/query.js";
import type { EditContext } from "./context.js";
import { splitAt } from "./edit.js";
import { addGenerator, addText, setTextAnimation } from "./text.js";
import { addTransition } from "./transitions.js";
import { setClipAnimation } from "./visual.js";
import { applyFilter } from "./color.js";

/**
 * Talking-head jump-cut punch-in: alternates scale between `baseScale` (default 1.0)
 * and `punchScale` (default 1.12) across consecutive clips on the main track.
 */
export function autoPunchIn(
  ctx: EditContext,
  opts: { baseScale?: number; punchScale?: number } = {},
): { updated: number } {
  const project = ctx.draft;
  const main = mainTrack(project);
  if (main.locked) throw new EditError("TRACK_LOCKED", "The main track is locked");
  const base = Math.max(0.2, Math.min(4, opts.baseScale ?? 1.0));
  const punch = Math.max(0.2, Math.min(4, opts.punchScale ?? 1.12));
  let updated = 0;
  main.elementIds.forEach((id, idx) => {
    const el = project.elements[id];
    if (!el || (el.type !== "video" && el.type !== "image" && el.type !== "compound")) return;
    el.transform.scale = idx % 2 === 1 ? punch : base;
    ctx.touch(id);
    updated++;
  });
  if (!updated) throw new EditError("INVALID_ARGUMENT", "Add at least one clip to the main track first.");
  return { updated };
}

/**
 * Beat-sync montage cut: splits main-track clips on every existing beat marker.
 * Optionally adds a subtle `zoom_pulse` combo or `flash` transition at beat cuts.
 */
export function beatSyncCuts(
  ctx: EditContext,
  opts: { addTransitions?: boolean; transitionType?: string } = {},
): { splits: number; createdIds: string[] } {
  const project = ctx.draft;
  const times = project.beatMarkers.map((b) => b.timeSeconds).filter((t) => t > 0.05);
  if (!times.length) throw new EditError("INVALID_ARGUMENT", "Add or detect beat markers first.");
  const res = splitAt(ctx, { times, snap: "projectFrame" });
  if (opts.addTransitions) {
    const main = mainTrack(project);
    const type = opts.transitionType ?? "flash";
    for (let i = 0; i < main.elementIds.length - 1; i++) {
      try {
        addTransition(ctx, { fromElementId: main.elementIds[i], type, durationSeconds: 0.25 });
      } catch {
        /* clip too short for transition */
      }
    }
  }
  return { splits: res.splits, createdIds: res.createdIds };
}

export const STARTER_TEMPLATES = [
  { id: "reels_hook", name: "Reels Hook", description: "Cinema letterbox + viral yellow hook title with Mask Reveal" },
  { id: "talking_head", name: "Talking Head", description: "Auto-blurred background fill + alternating 1.12× jump-cut punch-ins" },
  { id: "travel_montage", name: "Travel Montage", description: "Golden hour look + smooth dissolves across main clips" },
  { id: "product_showcase", name: "Product Showcase", description: "Ken Burns slow zoom on clips + clean lower third" },
  { id: "retro_vhs", name: "Retro Super 8", description: "Super 8 film effect + warm vintage grade across main clips" },
] as const;

export type StarterTemplateId = (typeof STARTER_TEMPLATES)[number]["id"];

/** Apply a one-click creator starter template to the current timeline. */
export function applyStarterTemplate(
  ctx: EditContext,
  templateId: StarterTemplateId,
): { templateId: StarterTemplateId; applied: string[] } {
  const project = ctx.draft;
  const main = mainTrack(project);
  const applied: string[] = [];

  switch (templateId) {
    case "reels_hook": {
      addGenerator(ctx, { generatorId: "letterbox", start: 0, duration: 5 });
      const title = addText(ctx, { text: "WATCH TILL THE END", start: 0.1, duration: 2.5, presetId: "hormozi_bold", transform: { y: 0.22 } });
      setTextAnimation(ctx, title.id, { in: { id: "mask_reveal_up", durationSeconds: 0.45 } });
      applied.push("letterbox", "hook title");
      break;
    }
    case "talking_head": {
      project.canvas.backgroundBlur = true;
      applied.push("blurred canvas fill");
      if (main.elementIds.length) {
        autoPunchIn(ctx, { baseScale: 1.0, punchScale: 1.12 });
        applied.push("alternating 1.12× punch-in");
      }
      break;
    }
    case "travel_montage": {
      for (const id of main.elementIds) {
        const el = project.elements[id];
        if (el && (el.type === "video" || el.type === "image")) {
          applyFilter(ctx, el, "golden_hour", 70);
        }
      }
      for (let i = 0; i < main.elementIds.length - 1; i++) {
        try {
          addTransition(ctx, { fromElementId: main.elementIds[i], type: "dissolve", durationSeconds: 0.5 });
        } catch {
          /* clip too short */
        }
      }
      applied.push("golden hour filter", "dissolve transitions");
      break;
    }
    case "product_showcase": {
      for (const id of main.elementIds) {
        const el = project.elements[id];
        if (el && (el.type === "video" || el.type === "image")) {
          setClipAnimation(ctx, el, { combo: { id: "ken_burns", durationSeconds: Math.min(10, Math.max(1, el.duration)) } });
        }
      }
      addGenerator(ctx, { generatorId: "lower_third", start: 0.3, duration: 4, label: "NEW DROP · FEATURED" });
      applied.push("ken burns zoom", "lower third");
      break;
    }
    case "retro_vhs": {
      for (const id of main.elementIds) {
        const el = project.elements[id];
        if (el && (el.type === "video" || el.type === "image")) {
          applyFilter(ctx, el, "film_fade", 65);
          if (!el.effects.some((f) => f.effectId === "super_8")) {
            el.effects.push({ instanceId: ctx.ids("fx"), effectId: "super_8", intensity: 75, params: { scratches: 40, flicker: 35 } });
            ctx.touch(id);
          }
        }
      }
      applied.push("film fade", "super 8 effect");
      break;
    }
    default:
      throw new EditError("INVALID_ARGUMENT", `Unknown template "${String(templateId)}"`);
  }
  return { templateId, applied };
}
