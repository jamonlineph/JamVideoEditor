import { canvasPixelSize } from "../canvas.js";
import type { ElementBox } from "../ops/groups.js";
import { withinElement } from "../ops/groups.js";
import type { Element, Project } from "../schema.js";
import { evaluateElement, type CaptionLayer, type TextLayer } from "./scene.js";

export type TextBoxLayer = TextLayer | CaptionLayer;

/**
 * The size elements have at a time, cropped and scaled but not rotated, without what their effects and
 * animations do for a moment. Only the renderer can measure text, so those layers are returned for it.
 */
export function elementBoxes(project: Project, ids: readonly string[], time: number): { canvas: { width: number; height: number }; boxes: Record<string, ElementBox>; text: TextBoxLayer[] } {
  const canvas = canvasPixelSize(project.canvas);
  const boxes: Record<string, ElementBox> = {};
  const text: TextBoxLayer[] = [];
  for (const id of ids) {
    const el = project.elements[id];
    if (!el || !("transform" in el)) continue;
    const still = { ...el, effects: [], ...(el.type === "text" && { animation: {} }) } as Element;
    // The last moment of a clip is already after it.
    const layer = evaluateElement(project, still, Math.min(withinElement(el, time), el.start + el.duration - 1e-3), canvas);
    if (!layer || !("cx" in layer)) continue;
    if (layer.kind === "text" || layer.kind === "caption") text.push(layer);
    else boxes[id] = { left: -layer.width / 2, right: layer.width / 2, top: -layer.height / 2, bottom: layer.height / 2 };
  }
  return { canvas, boxes, text };
}
