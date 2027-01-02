import type { MediaAsset, Project } from "../schema.js";
import { isBuiltinLut } from "./luts.js";
import { resolveCaptionStyle } from "./scene.js";
import { exactFps, fpsRational } from "../units.js";
import { allElements } from "../timeline/sequences.js";

/** What a compositor host needs to read each media file the project draws. */
export interface MediaRenderInfo {
  path: string;
  kind: "video" | "image";
  width: number;
  height: number;
  /** ffmpeg frame-rate expression, e.g. "30" or "30000/1001". */
  fpsExpr: string;
  fps: number;
  videoCodec?: string;
  colorTransfer?: string;
  /** HDR sources: peak brightness in nits for tone mapping (default 1000). */
  hdrPeakNits?: number;
  /** Force a YUV->RGB matrix when the file is untagged (e.g. "bt709"). */
  inColorMatrix?: string;
  editingProxy?: EditingProxy;
}

export type EditingProxy = Pick<MediaRenderInfo, "path" | "width" | "height">;

export interface RenderContext {
  project: Project;
  media: Record<string, MediaRenderInfo>;
  /** LUT key (cubePath or catalog id) -> .cube file path. */
  luts: Record<string, string>;
  ffmpeg: string;
  hideCaptions?: boolean;
  hwaccel?: boolean;
  /** Font files imported into the workspace that this project uses. */
  fonts?: UserFont[];
}

/** A font file imported into the workspace (its `fonts` folder). */
export interface UserFont {
  family: string;
  /** Absolute path of a .ttf, .otf, .woff or .woff2 file. */
  file: string;
  /** CSS font-weight descriptor: "700", or a range such as "100 900" for variable fonts. */
  weight: string;
  italic: boolean;
}

/** Font families a project's text and captions use. */
export function projectFontFamilies(project: Project): Set<string> {
  const families = new Set<string>();
  for (const el of allElements(project)) {
    if (el.type === "text") families.add(el.style.fontFamily);
    if (el.type === "caption") families.add(resolveCaptionStyle(el).style.fontFamily);
  }
  return families;
}

/** Common broadcast rates as exact rationals so long clips do not drift. */
export function fpsExpression(fps: number | undefined): { expr: string; value: number } {
  if (!fps || !Number.isFinite(fps)) return { expr: "30", value: 30 };
  const value = exactFps(fps);
  return { expr: fpsRational(fps), value: value === fps ? Math.round(fps * 1000) / 1000 : value };
}

/** Media, LUTs and warnings for drawing a project (shared by the export host and the desktop preview). */
export function renderContextFor(project: Project, opts: { ffmpeg: string; hideCaptions?: boolean; hwaccel?: boolean; editingProxies?: Record<string, EditingProxy>; fonts?: UserFont[] }): { ctx: RenderContext; warnings: string[] } {
  const media: Record<string, MediaRenderInfo> = {};
  const warnings: string[] = [];
  const used = new Set<string>();
  const luts: Record<string, string> = {};
  for (const el of allElements(project)) {
    if (el.type === "video" || el.type === "image") used.add(el.mediaId);
    if (el.type === "video" && el.stabilization) used.add(el.stabilization.mediaId);
    if (el.type === "video" && el.smooth) used.add(el.smooth.mediaId);
    if (el.type === "sticker" && el.cutoutMaskId) used.add(el.cutoutMaskId);
    if ("effects" in el) for (const fx of el.effects) if (fx.subjectMaskId) used.add(fx.subjectMaskId);
    if ("color" in el && el.color.lut) {
      if (el.color.lut.cubePath) luts[el.color.lut.cubePath] = el.color.lut.cubePath;
      else if (!isBuiltinLut(el.color.lut.id)) warnings.push(`LUT "${el.color.lut.id}" is unknown and was skipped; use lutId "custom" with a .cube file`);
    }
  }
  for (const id of used) {
    const m: MediaAsset | undefined = project.media[id];
    if (!m) continue;
    const fps = fpsExpression(m.fps);
    media[id] = {
      path: m.path,
      kind: m.kind === "image" ? "image" : "video",
      width: m.width ?? 1920,
      height: m.height ?? 1080,
      fpsExpr: fps.expr,
      fps: fps.value,
      ...(m.videoCodec ? { videoCodec: m.videoCodec } : {}),
      ...(m.colorTransfer ? { colorTransfer: m.colorTransfer } : {}),
      ...(m.hdrPeakNits ? { hdrPeakNits: m.hdrPeakNits } : {}),
      ...(!m.colorSpace && (m.height ?? 0) >= 720 && m.kind === "video" ? { inColorMatrix: "bt709" } : {}),
      ...(opts.editingProxies?.[id] ? { editingProxy: opts.editingProxies[id] } : {}),
    };
  }
  const families = projectFontFamilies(project);
  const fonts = (opts.fonts ?? []).filter((f) => families.has(f.family));
  return {
    ctx: { project, media, luts, ffmpeg: opts.ffmpeg, ...(opts.hideCaptions ? { hideCaptions: true } : {}), ...(opts.hwaccel === false ? { hwaccel: false } : {}), ...(fonts.length ? { fonts } : {}) },
    warnings: [...new Set(warnings)],
  };
}
