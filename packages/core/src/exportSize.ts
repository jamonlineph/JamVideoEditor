import { SHORT_SIDE, type Size } from "./canvas.js";
import { renderSizeFor } from "./render/scene.js";
import type { ExportSettings, Project } from "./schema.js";
import { compositionDuration } from "./timeline/query.js";
import { exactFps } from "./units.js";

// How big exports are. The exporter uses the same numbers, so the estimate follows it.

const BITRATE_1080P30 = { low: 5e6, medium: 8e6, high: 12e6, max: 24e6 } as const;
/** ProRes 422 HQ at 1080p30. It has no quality setting. */
const PRORES_1080P30 = 220e6;
export const FAST_PRESET_HEIGHT = { "fast-720p": 720, "fast-1080p": 1080 } as const;
export type FastPreset = keyof typeof FAST_PRESET_HEIGHT;
export const WEBM_AUDIO_KBPS = 160;
const PCM_16_BITRATE = 48_000 * 2 * 16;
const PCM_32_BITRATE = 48_000 * 2 * 32;

/** Bits per second the encoder is asked for. */
export function exportBitrate(size: Size, fps: number, quality: ExportSettings["quality"], codec: string, factor = 1): number {
  const scale = ((size.width * size.height) / (1080 * 1920)) * Math.pow(fps / 30, 0.75);
  return Math.round(Math.max(600e3, BITRATE_1080P30[quality] * scale * (codec === "hevc" ? 0.65 : codec === "vp9" ? 0.7 : 1) * factor));
}

/** About how many bytes an export will take, or null where it depends on the pictures alone (GIF and stills). */
export function estimateExportBytes(project: Project, preset?: FastPreset): number | null {
  const settings = project.exportSettings;
  const format = preset ? "video" : settings.format;
  if (format === "gif" || format === "still") return null;
  const seconds = compositionDuration(project);
  if (format === "audio") return Math.round((seconds * (settings.audioFormat === "wav" ? PCM_32_BITRATE : Math.min(320, settings.audioBitrateKbps) * 1000)) / 8);
  const size = renderSizeFor(project, preset ? FAST_PRESET_HEIGHT[preset] : SHORT_SIDE[settings.resolution]);
  const fps = exactFps(preset ? 30 : settings.fps);
  const codec = preset ? "h264" : format === "webm" ? "vp9" : settings.codec;
  const video = codec === "prores" ? PRORES_1080P30 * ((size.width * size.height) / (1080 * 1920)) * (fps / 30) : exportBitrate(size, fps, settings.quality, codec);
  const audio = codec === "prores" ? PCM_16_BITRATE : (codec === "vp9" ? WEBM_AUDIO_KBPS : settings.audioBitrateKbps) * 1000;
  return Math.round((seconds * (video + audio)) / 8);
}
