import type { Element, Project } from "../schema.js";
import { EditError } from "../errors.js";
import { EPS, cleanTime } from "../units.js";
import { assertUnlocked, isOnMain, mainTrack, requireElement } from "../timeline/query.js";
import type { EditContext } from "./context.js";
import { copyElements, pasteElements } from "./clipboard.js";
import { duplicateElement } from "./arrange.js";
import { evaluateProperty, setTransform } from "./visual.js";

/** Everything in the same groups as these elements, them included. */
export function withGroups(project: Project, ids: readonly string[]): string[] {
  const groups = new Set(ids.map((id) => project.elements[id]?.groupId).filter(Boolean));
  if (!groups.size) return [...new Set(ids)];
  return [...new Set([...ids, ...Object.values(project.elements).filter((el) => el.groupId && groups.has(el.groupId)).map((el) => el.id)])];
}

/** Put elements in one group. Groups they were in join it whole. */
export function groupElements(ctx: EditContext, ids: string[]): string {
  const project = ctx.draft;
  for (const id of ids) requireElement(project, id);
  const all = withGroups(project, ids);
  if (all.length < 2) throw new EditError("INVALID_ARGUMENT", "Select at least two clips to group");
  const groupId = ctx.ids("grp");
  for (const id of all) project.elements[id].groupId = groupId;
  ctx.touch(...all);
  return groupId;
}

/** Take apart the groups these elements are in. Returns the elements that were in them. */
export function ungroupElements(ctx: EditContext, ids: string[]): string[] {
  const project = ctx.draft;
  for (const id of ids) requireElement(project, id);
  const members = withGroups(project, ids).filter((id) => project.elements[id].groupId);
  if (!members.length) throw new EditError("INVALID_ARGUMENT", "These clips are not in a group");
  for (const id of members) delete project.elements[id].groupId;
  ctx.touch(...members);
  return members;
}

export function setLocked(ctx: EditContext, ids: string[], locked: boolean) {
  for (const id of ids) {
    const el = requireElement(ctx.draft, id);
    if (!!el.locked === locked) continue;
    if (locked) el.locked = true;
    else delete el.locked;
    ctx.touch(id);
  }
}

/**
 * Move several elements together in time. They keep their distances; none goes before 0.
 * With the magnet on, main-track clips move as one run to the nearest gap between the others, and
 * the rest go as far as they did. Returns how far they moved.
 */
export function moveElements(ctx: EditContext, ids: string[], deltaSeconds: number): number {
  const project = ctx.draft;
  const els = [...new Set(ids)].map((id) => requireElement(project, id));
  if (!els.length) throw new EditError("INVALID_ARGUMENT", "No elements to move");
  for (const el of els) assertUnlocked(project, el);
  let delta = Math.max(deltaSeconds, -Math.min(...els.map((el) => el.start)));
  const free = els.filter((el) => !isOnMain(project, el));
  const main = mainTrack(project);
  const run = main.elementIds.filter((id) => els.some((el) => el.id === id)).map((id) => project.elements[id]);
  const moved = new Map<string, number>();
  if (run.length && project.rippleSettings.magnetEnabled) {
    const rest = main.elementIds.filter((id) => !run.some((el) => el.id === id));
    const center = run[0].start + delta + run.reduce((sum, el) => sum + el.duration, 0) / 2;
    let start = 0;
    let index = 0;
    for (const id of rest) {
      const { duration } = project.elements[id];
      if (start + duration / 2 >= center) break;
      start += duration;
      index++;
    }
    delta = cleanTime(start - run[0].start);
    for (const el of run) {
      moved.set(el.id, start - el.start);
      start += el.duration;
    }
    const order = [...rest.slice(0, index), ...run.map((el) => el.id), ...rest.slice(index)];
    if (order.some((id, i) => main.elementIds[i] !== id)) main.elementIds = order;
  } else for (const el of run) el.start = cleanTime(el.start + delta);
  for (const el of free) {
    // What sits on a clip that moves stays on it.
    el.start = cleanTime(Math.max(0, el.start + (moved.get(el.anchor?.elementId ?? "") ?? delta)));
    ctx.positioned.add(el.id);
  }
  ctx.touch(...els.map((el) => el.id));
  return delta;
}

/** Move several elements on the picture by the same amount, in parts of its width and height. */
export function nudgeElements(ctx: EditContext, ids: string[], by: { x: number; y: number }, time: number) {
  for (const id of new Set(ids)) {
    const el = requireElement(ctx.draft, id);
    if (!("transform" in el)) continue;
    const at = withinElement(el, time);
    setTransform(ctx, el, { x: evaluateProperty(el, "x", at) + by.x, y: evaluateProperty(el, "y", at) + by.y }, at);
  }
}

/** The nearest moment at which an element is on screen. */
export function withinElement(el: Pick<Element, "start" | "duration">, time: number): number {
  return Math.min(el.start + el.duration, Math.max(el.start, time));
}

/** Copy elements to right after them: one like `duplicateElement`, several as a run that keeps its distances. */
export function duplicateElements(ctx: EditContext, ids: string[]): string[] {
  const project = ctx.draft;
  const els = [...new Set(ids)].map((id) => requireElement(project, id));
  if (els.length === 1) return [duplicateElement(ctx, els[0]).id];
  const mains = els.filter((el) => isOnMain(project, el));
  const at = Math.max(...(mains.length ? mains : els).map((el) => el.start + el.duration));
  const clip = copyElements(project, els.map((el) => el.id));
  // Main clips go in at `at`, so everything else counts from the first of them.
  if (mains.length) clip.origin = Math.min(...mains.map((el) => el.start));
  return pasteElements(ctx, clip, at);
}

export const ALIGN_EDGES = ["left", "center", "right", "top", "middle", "bottom"] as const;
export type AlignEdge = (typeof ALIGN_EDGES)[number];

/** A box around an element as it is drawn at scale and before rotation, from its centre, in canvas pixels. */
export interface ElementBox {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** How far a box reaches from its centre once it is turned. */
export function rotatedBox(box: ElementBox, degrees: number): ElementBox {
  const a = (degrees * Math.PI) / 180;
  const corners = [[box.left, box.top], [box.right, box.top], [box.right, box.bottom], [box.left, box.bottom]].map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
  const [xs, ys] = [corners.map((c) => c[0]), corners.map((c) => c[1])];
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

/**
 * Put elements against an edge of the picture, or in its middle, by the size they really have.
 * `boxes` comes from `elementBoxes`, and from the renderer for text. Animated positions get a keyframe at `time`.
 */
export function alignElements(ctx: EditContext, ids: string[], edge: AlignEdge, boxes: Record<string, ElementBox>, canvas: { width: number; height: number }, time: number) {
  const across = edge === "left" || edge === "center" || edge === "right";
  const length = across ? canvas.width : canvas.height;
  for (const id of new Set(ids)) {
    const el = requireElement(ctx.draft, id);
    if (!("transform" in el)) throw new EditError("INVALID_ELEMENT_TYPE", `${el.id} is ${el.type}, which has no place on the picture`);
    const box = boxes[id];
    if (!box) throw new EditError("INTERNAL", `The size of ${id} is not known`);
    const at = withinElement(el, time);
    const turned = rotatedBox(box, evaluateProperty(el, "rotationDegrees", at));
    const [from, to] = across ? [turned.left, turned.right] : [turned.top, turned.bottom];
    const place = edge === "left" || edge === "top" ? -from : edge === "right" || edge === "bottom" ? length - to : (length - from - to) / 2;
    const key = across ? "x" : "y";
    const value = place / length;
    if (Math.abs(value - evaluateProperty(el, key, at)) > EPS) setTransform(ctx, el, { [key]: value }, at);
  }
}
