import { mainTrack, type Element, type Project } from "@jamcut/core";
import { live } from "./live.js";
import { ui } from "./uiStore.js";

type VideoEl = Extract<Element, { type: "video" }>;

/** The multicam piece on the main track under timeline time t, if any. */
export function multicamPieceAt(project: Project, t: number, groupId?: string): VideoEl | undefined {
  for (const id of mainTrack(project).elementIds) {
    const el = project.elements[id];
    if (el?.type !== "video" || !el.multicam || (groupId && el.multicam.groupId !== groupId)) continue;
    if (t >= el.start - 1e-6 && t < el.start + el.duration - 1e-6) return el;
  }
  return undefined;
}

/**
 * Cut to a camera angle at the playhead (live switching while playing). With the playhead outside
 * the clip, the fallback piece changes angle as a whole. The piece now showing the angle is selected.
 */
export async function cutToAngle(angle: number, fallback?: VideoEl): Promise<void> {
  const project = live.state.project;
  if (!project) return;
  const playhead = ui.get().playhead;
  const piece = multicamPieceAt(project, playhead, fallback?.multicam?.groupId) ?? fallback;
  if (!piece?.multicam || piece.multicam.angle === angle) return;
  const inside = playhead > piece.start + 1e-3 && playhead < piece.start + piece.duration - 1e-3;
  const r = await live.run<{ elementIds: string[] }>("switchAngle", { elementId: piece.id, angle, timeSeconds: inside ? playhead : piece.start });
  const showing = r?.elementIds[0] ?? piece.id;
  if (r) void live.call("setSelection", { elementIds: [showing] }).catch(() => {});
}
