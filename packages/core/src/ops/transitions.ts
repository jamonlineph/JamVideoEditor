import type { EffectEasing, Transition } from "../schema.js";
import { findCatalogItem } from "../catalog/index.js";
import { EditError } from "../errors.js";
import { EPS, cleanTime } from "../units.js";
import { mainTrack, requireElement } from "../timeline/query.js";
import { handleCoveredTransitionDuration, maxTransitionDuration } from "../timeline/handles.js";
import type { EditContext } from "./context.js";

/** Settings limited to what the transition has, within their ranges. */
function checkedParams(type: string, params: Record<string, number> = {}): Record<string, number> {
  const settings = findCatalogItem("transitions", type)?.settings ?? [];
  return Object.fromEntries(
    Object.entries(params).map(([name, value]) => {
      const def = settings.find((s) => s.name === name);
      if (!def) throw new EditError("INVALID_ARGUMENT", `Transition "${type}" has no setting "${name}"`, { settings: settings.map((s) => s.name) });
      return [name, Math.max(def.min ?? -Infinity, Math.min(def.max ?? Infinity, value))];
    }),
  );
}

/**
 * Add (or replace) a transition between a main-track clip and the next one.
 * Transitions are centered on the cut and use media handles (spare footage past the cut) when the
 * clips have them; without handles the edge frame is held. Durations are clamped to the shorter clip.
 * `type: "none"` removes the transition. `params` are the settings its catalog item lists; changing a
 * transition of the same type keeps the settings you leave out, and `easing: null` goes back to the default.
 */
export function addTransition(ctx: EditContext, opts: { fromElementId: string; type: string; durationSeconds: number; params?: Record<string, number>; easing?: EffectEasing | null }): Transition | null {
  const project = ctx.draft;
  const from = requireElement(project, opts.fromElementId);
  const order = mainTrack(project).elementIds;
  const i = order.indexOf(from.id);
  if (i < 0) throw new EditError("INVALID_ARGUMENT", "Transitions apply to main-track clips", { elementId: from.id });
  const toId = order[i + 1];
  if (!toId) throw new EditError("INVALID_ARGUMENT", `${from.id} is the last main-track clip; there is no cut after it`);
  const existing = project.transitions.findIndex((t) => t.fromElementId === from.id);
  if (opts.type === "none") {
    if (existing >= 0) project.transitions.splice(existing, 1);
    ctx.touch(from.id, toId);
    return null;
  }
  const to = requireElement(project, toId);
  const max = maxTransitionDuration(project, from, to);
  if (max <= EPS) throw new EditError("INVALID_RANGE", "The clips at this cut are too short for a transition", { fromElementId: from.id, toElementId: toId });
  let duration = opts.durationSeconds;
  if (duration > max) {
    ctx.warn(`Transition shortened to ${max.toFixed(3)}s (it cannot be longer than the shorter clip)`);
    duration = max;
  }
  if (handleCoveredTransitionDuration(project, from, to) < duration - EPS) {
    ctx.warn("These clips have no spare footage at the cut, so their edge frames are held during the transition. Trim the clips a little for motion on both sides.");
  }
  const before = existing >= 0 && project.transitions[existing].type === opts.type ? project.transitions[existing] : undefined;
  const params = { ...before?.params, ...checkedParams(opts.type, opts.params) };
  const easing = opts.easing === undefined ? before?.easing : opts.easing;
  const tr: Transition = { id: existing >= 0 ? project.transitions[existing].id : ctx.ids("tr"), type: opts.type, fromElementId: from.id, toElementId: toId, durationSeconds: cleanTime(duration), ...(Object.keys(params).length && { params }), ...(easing && { easing }) };
  if (existing >= 0) project.transitions[existing] = tr;
  else project.transitions.push(tr);
  ctx.touch(from.id, toId);
  return tr;
}
