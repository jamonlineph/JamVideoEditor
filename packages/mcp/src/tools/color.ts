import { z } from "zod";
import {
  COLOR_GRADE_KEYS,
  CURVE_CHANNELS,
  EditError,
  EffectEasingSchema,
  HSL_BANDS,
  WHEELS,
  applyEffect,
  clearEffects,
  applyFilter,
  applyLut,
  assertCatalogId,
  getCatalogItem,
  requireElement,
  setColorGrade,
  setColorWheel,
  setCurve,
  setHsl,
  type ColorGrade,
} from "@jamcut/core";
import { runFfmpeg } from "@jamcut/engine";
import { defineTool } from "../defineTool.js";
import { element, elementIdsOpt, expectedVersion, mutate, resolveElementId, resolveElementIds, used } from "./common.js";

const slider = z.number().min(-100).max(100);
const gradeShape = Object.fromEntries(COLOR_GRADE_KEYS.map((k) => [k, (k === "fade" ? z.number().min(0).max(100) : slider).optional()])) as Record<(typeof COLOR_GRADE_KEYS)[number], z.ZodOptional<z.ZodNumber>>;

export const colorTools = [
  defineTool({
    name: "sampleSourceColor",
    title: "Sample source color",
    category: "color",
    description: "The color of a media file at a point (u, v from the top-left, 0..1) and source time, averaged over a small patch. Reads the original pixels, before any effect: use it to pick a green-screen key color.",
    input: z.object({ mediaId: z.string(), u: z.number().min(0).max(1), v: z.number().min(0).max(1), sourceSeconds: z.number().min(0).optional() }),
    readOnly: true,
    handler: async (a, ctx) => {
      const media = ctx.host.project.media[a.mediaId];
      if (!media) throw new EditError("MEDIA_NOT_FOUND", `No media with id "${a.mediaId}"`, { mediaId: a.mediaId });
      if (!media.hasVideo) throw new EditError("UNSUPPORTED_MEDIA", `${media.name} has no picture`);
      const seek = media.kind === "video" && a.sourceSeconds ? ["-ss", a.sourceSeconds.toFixed(4)] : [];
      // A patch about 1% of the short side, averaged down to one pixel.
      const crop = `crop='max(2,min(iw,ih)/100)':'max(2,min(iw,ih)/100)':'min(iw-out_w,max(0,iw*${a.u}-out_w/2))':'min(ih-out_h,max(0,ih*${a.v}-out_h/2))',scale=1:1:flags=area`;
      const { stdout } = await runFfmpeg([...seek, "-i", media.path, "-frames:v", "1", "-vf", crop, "-pix_fmt", "rgb24", "-f", "rawvideo", "-"], { collectStdout: true });
      if (stdout.length < 3) throw new EditError("INTERNAL", "Could not read a frame from the media");
      const hex = "#" + [stdout[0], stdout[1], stdout[2]].map((n) => n.toString(16).padStart(2, "0")).join("").toUpperCase();
      return { color: hex, rgb: [stdout[0], stdout[1], stdout[2]] };
    },
  }),
  defineTool({
    name: "getColor",
    title: "Get color",
    category: "color",
    description: "Full color settings of an element: 13-slider grade, wheels, HSL, curves, filter, LUT and effects.",
    input: z.object({ elementId: z.string().optional() }),
    readOnly: true,
    handler: (a, ctx) => {
      const el = element(ctx, a.elementId);
      if (!("color" in el)) throw new EditError("INVALID_ELEMENT_TYPE", `${el.id} (${el.type}) has no color settings`);
      return { elementId: el.id, color: el.color, effects: "effects" in el ? el.effects : [] };
    },
  }),
  defineTool({
    name: "setColorGrade",
    title: "Set color grade",
    category: "color",
    description: "Set any of the 13 sliders (-100..100; fade 0..100): exposure, brightness, contrast, highlights, shadows, whites, blacks, temperature, tint, vibrance, saturation, clarity, fade. presetId applies an adjustPresets entry first; reset zeroes everything first.",
    input: z.object({ elementId: z.string().optional(), ...gradeShape, presetId: z.string().optional(), reset: z.boolean().optional(), expectedVersion }),
    handler: ({ elementId, presetId, reset, expectedVersion: ev, ...sliders }, ctx) => {
      const id = resolveElementId(ctx, elementId);
      const preset = presetId ? (getCatalogItem("adjustPresets", presetId).data as { grade: Partial<ColorGrade> }).grade : {};
      const patch = { ...preset, ...Object.fromEntries(Object.entries(sliders).filter(([, v]) => v !== undefined)) } as Partial<ColorGrade>;
      return mutate(ctx, "Adjust color", (c) => setColorGrade(c, requireElement(c.draft, id), patch, reset || !!presetId), { expectedVersion: ev }, () => ({ grade: (ctx.host.project.elements[id] as { color: { grade: ColorGrade } }).color.grade }));
    },
  }),
  defineTool({
    name: "setColorWheel",
    title: "Set color wheel",
    category: "color",
    description: "Set a color wheel (shadows, midtones, highlights, global): hue 0..360 and intensity 0..100.",
    input: z.object({ elementId: z.string().optional(), wheel: z.enum(WHEELS), hue: z.number().min(0).max(360).optional(), intensity: z.number().min(0).max(100).optional(), expectedVersion }),
    handler: ({ elementId, wheel, expectedVersion: ev, ...v }, ctx) => {
      const id = resolveElementId(ctx, elementId);
      return mutate(ctx, `Color wheel ${wheel}`, (c) => setColorWheel(c, requireElement(c.draft, id), wheel, v), { expectedVersion: ev });
    },
  }),
  defineTool({
    name: "setHSL",
    title: "Set HSL",
    category: "color",
    description: "8-band HSL: adjust hue, saturation and luminance (-100..100) of red, orange, yellow, green, aqua, blue, purple or magenta.",
    input: z.object({ elementId: z.string().optional(), band: z.enum(HSL_BANDS), hue: z.number().min(-100).max(100).optional(), saturation: z.number().min(-100).max(100).optional(), luminance: z.number().min(-100).max(100).optional(), expectedVersion }),
    handler: ({ elementId, band, expectedVersion: ev, ...v }, ctx) => {
      const id = resolveElementId(ctx, elementId);
      return mutate(ctx, `HSL ${band}`, (c) => setHsl(c, requireElement(c.draft, id), band, v), { expectedVersion: ev });
    },
  }),
  defineTool({
    name: "setCurve",
    title: "Set curve",
    category: "color",
    description: "Tone curve for luma, red, green or blue: control points {x, y} in 0..1 (at least 2, distinct x).",
    input: z.object({ elementId: z.string().optional(), channel: z.enum(CURVE_CHANNELS), points: z.array(z.object({ x: z.number().min(0).max(1), y: z.number().min(0).max(1) })).min(2).max(16), expectedVersion }),
    handler: (a, ctx) => {
      const id = resolveElementId(ctx, a.elementId);
      return mutate(ctx, `Curve ${a.channel}`, (c) => setCurve(c, requireElement(c.draft, id), a.channel, a.points), { expectedVersion: a.expectedVersion });
    },
  }),
  defineTool({
    name: "applyFilter",
    title: "Apply filter",
    category: "color",
    description: "Apply a filter look (listCatalog kind filters) at intensity 0..100 (default: the one in its catalog data, or 100), to one element or to several with elementIds as one undo step; filterId \"none\" removes it.",
    input: z.object({ elementId: z.string().optional(), elementIds: elementIdsOpt, filterId: z.string(), intensity: z.number().min(0).max(100).optional(), expectedVersion }),
    handler: (a, ctx) => {
      assertCatalogId("filters", a.filterId);
      const ids = resolveElementIds(ctx, a);
      return used(ctx, "filters", a.filterId, mutate(ctx, `Filter ${a.filterId}`, (c) => {
        for (const id of ids) applyFilter(c, requireElement(c.draft, id), a.filterId, a.intensity);
      }, { expectedVersion: a.expectedVersion }));
    },
  }),
  defineTool({
    name: "applyLUT",
    title: "Apply LUT",
    category: "color",
    description: "Apply a camera log → Rec.709 LUT (Apple Log 1/2, S-Log2/3, C-Log 1/2/3, D-Log / D-Log M, F-Log 1/2, V-Log / V-Log L) or lutId \"custom\" with an absolute cubePath. \"none\" removes it. elementIds does several as one undo step.",
    input: z.object({ elementId: z.string().optional(), elementIds: elementIdsOpt, lutId: z.string(), cubePath: z.string().optional(), intensity: z.number().min(0).max(100).optional(), expectedVersion }),
    handler: (a, ctx) => {
      if (a.lutId !== "none") assertCatalogId("luts", a.lutId);
      if (a.lutId === "custom" && !a.cubePath) throw new EditError("INVALID_ARGUMENT", "lutId custom requires cubePath");
      if (a.cubePath && !a.cubePath.toLowerCase().endsWith(".cube")) throw new EditError("INVALID_ARGUMENT", "cubePath must point to a .cube file");
      const ids = resolveElementIds(ctx, a);
      return used(ctx, "luts", a.lutId, mutate(ctx, `LUT ${a.lutId}`, (c) => {
        for (const id of ids) applyLut(c, requireElement(c.draft, id), { id: a.lutId, cubePath: a.cubePath, intensity: a.intensity ?? 100 });
      }, { expectedVersion: a.expectedVersion }));
    },
  }),
  defineTool({
    name: "applyEffect",
    title: "Apply effect",
    category: "color",
    description: "Add an effect (listCatalog kind effects) with intensity/params, update an instance (instanceId), or remove one (remove: true). elementIds does several elements as one undo step. effectId \"none\" removes every effect.",
    input: z.object({
      elementId: z.string().optional(),
      elementIds: elementIdsOpt,
      effectId: z.string(),
      intensity: z.number().min(0).max(100).optional(),
      params: z.record(z.string(), z.union([z.number(), z.string(), z.boolean()])).optional(),
      instanceId: z.string().optional(),
      timing: z
        .object({
          mode: z.enum(["in", "out", "through", "loop", "beat"]).describe("beat: on each beat marker, then settles (zoom_pulse, color_pulse, bounce, exposure_pulse, flash, light_pulse, blackout, subject_pulse and negative_flash pulse with it; others fade with it). in: strongest at the clip's start, then gone. out: builds up at the clip's end. through: builds up across the clip. loop: comes and goes."),
          seconds: z.number().min(0.05).max(60).optional().describe("Length of the start, the end or one loop, or how long it settles after a beat"),
          every: z.number().int().min(1).max(4).optional().describe("beat: 1 acts on every beat (More), 2 on every second one (Less)"),
          easing: EffectEasingSchema.optional(),
        })
        .nullable()
        .optional()
        .describe("When the effect acts within the clip; null for the whole clip (the default)"),
      remove: z.boolean().optional(),
      expectedVersion,
    }),
    handler: ({ elementId, elementIds, expectedVersion: ev, ...a }, ctx) => {
      const ids = resolveElementIds(ctx, { elementId, elementIds });
      if (elementIds && a.instanceId) throw new EditError("INVALID_ARGUMENT", "instanceId belongs to one element: pass elementId");
      if (a.effectId === "none") {
        return mutate(ctx, "Remove effects", (c) => {
          for (const id of ids) clearEffects(c, requireElement(c.draft, id));
        }, { expectedVersion: ev });
      }
      const item = getCatalogItem("effects", a.effectId);
      if ((item.data as { requiresSubjectMask: boolean }).requiresSubjectMask && !a.remove && !a.instanceId) {
        throw new EditError("INVALID_ARGUMENT", `"${a.effectId}" is a subject effect: use applySubjectEffect, which computes the subject mask`);
      }
      const result = mutate(
        ctx,
        a.remove ? `Remove ${a.effectId}` : `Effect ${a.effectId}`,
        (c) => ids.map((id) => applyEffect(c, requireElement(c.draft, id), a)),
        { expectedVersion: ev },
        (made) => (elementIds ? { effects: made } : { effect: made[0] }),
      );
      return a.remove || a.instanceId ? result : used(ctx, "effects", a.effectId, result);
    },
  }),
];
