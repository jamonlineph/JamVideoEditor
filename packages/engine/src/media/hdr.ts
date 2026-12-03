import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/**
 * HDR to SDR for stills made by FFmpeg (thumbnails), with the same math as the compositor's
 * HDR_FS shader: PQ or HLG to light, BT.2390 tone mapping to 203-nit white on luminance, BT.2020
 * to BT.709 with out-of-gamut colors pulled toward grey, BT.1886 encoding.
 */
export type HdrTransfer = "pq" | "hlg";

export function hdrTransferOf(media: { colorTransfer?: string }): HdrTransfer | null {
  if (media.colorTransfer === "smpte2084") return "pq";
  if (media.colorTransfer === "arib-std-b67") return "hlg";
  return null;
}

const M1 = 0.1593017578125;
const M2 = 78.84375;
const C1 = 0.8359375;
const C2 = 18.8515625;
const C3 = 18.6875;
const SDR_WHITE = 203;

const pqToNits = (e: number) => {
  const p = Math.pow(Math.min(1, Math.max(0, e)), 1 / M2);
  return 10000 * Math.pow(Math.max(p - C1, 0) / (C2 - C3 * p), 1 / M1);
};
const nitsToPq = (nits: number) => {
  const y = Math.pow(Math.min(1, Math.max(0, nits / 10000)), M1);
  return Math.pow((C1 + C2 * y) / (1 + C3 * y), M2);
};

function hlgToNits(rgb: number[]): number[] {
  const a = 0.17883277;
  const b = 0.28466892;
  const c = 0.55991073;
  const scene = rgb.map((v) => {
    const e = Math.min(1, Math.max(0, v));
    return e <= 0.5 ? (e * e) / 3 : (Math.exp((e - c) / a) + b) / 12;
  });
  const ys = Math.max(0.2627 * scene[0] + 0.678 * scene[1] + 0.0593 * scene[2], 1e-6);
  return scene.map((s) => 1000 * Math.pow(ys, 0.2) * s);
}

function eetf(nits: number, peak: number): number {
  const srcMax = nitsToPq(peak);
  let e = nitsToPq(nits) / srcMax;
  const maxLum = nitsToPq(SDR_WHITE) / srcMax;
  const ks = 1.5 * maxLum - 0.5;
  if (e > ks) {
    const t = (e - ks) / (1 - ks);
    e = (2 * t ** 3 - 3 * t ** 2 + 1) * ks + (t ** 3 - 2 * t ** 2 + t) * (1 - ks) + (-2 * t ** 3 + 3 * t ** 2) * maxLum;
  }
  return pqToNits(Math.min(e, 1) * srcMax);
}

/** One HDR RGB code value (0..1, BT.2020) to an SDR BT.709 code value (0..1). */
export function hdrToSdr(rgb: [number, number, number], transfer: HdrTransfer, peakNits = 1000): [number, number, number] {
  const peak = Math.max(400, peakNits);
  const nits = transfer === "pq" ? rgb.map(pqToNits) : hlgToNits(rgb);
  const y = 0.2627 * nits[0] + 0.678 * nits[1] + 0.0593 * nits[2];
  const k = y > 1e-4 ? eetf(y, peak) / y : 1;
  const [r, g, b] = nits.map((v) => (v * k) / SDR_WHITE);
  let out = [
    1.6605 * r - 0.5876 * g - 0.0728 * b,
    -0.1246 * r + 1.1329 * g - 0.0083 * b,
    -0.0182 * r - 0.1006 * g + 1.1187 * b,
  ];
  const l = Math.min(1, Math.max(0, 0.2126 * out[0] + 0.7152 * out[1] + 0.0722 * out[2]));
  let fit = 1;
  for (const v of out) {
    if (v > 1) fit = Math.min(fit, (1 - l) / Math.max(v - l, 1e-6));
    if (v < 0) fit = Math.min(fit, l / Math.max(l - v, 1e-6));
  }
  out = out.map((v) => l + (v - l) * Math.min(1, Math.max(0, fit)));
  return out.map((v) => Math.pow(Math.min(1, Math.max(0, v)), 1 / 2.4)) as [number, number, number];
}

const LUT_SIZE = 33;

/** A .cube file of hdrToSdr (cached in the temp folder). */
export function hdrLutFile(transfer: HdrTransfer, peakNits = 1000): string {
  const peak = Math.round(Math.max(400, peakNits));
  const file = path.join(os.tmpdir(), `jamcut-hdr-v1-${transfer}-${peak}.cube`);
  if (fs.existsSync(file)) return file;
  const lines = [`TITLE "JamCut ${transfer.toUpperCase()} to SDR"`, `LUT_3D_SIZE ${LUT_SIZE}`];
  const n = LUT_SIZE - 1;
  for (let bi = 0; bi <= n; bi++) {
    for (let gi = 0; gi <= n; gi++) {
      for (let ri = 0; ri <= n; ri++) lines.push(hdrToSdr([ri / n, gi / n, bi / n], transfer, peak).map((v) => v.toFixed(6)).join(" "));
    }
  }
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${lines.join("\n")}\n`);
  fs.renameSync(tmp, file);
  return file;
}

/** A path inside a filter option: forward slashes, with `\`, `:`, `'` and `,` escaped. */
const filterPath = (p: string) => p.replace(/\\/g, "/").replace(/([:',\\[\]])/g, "\\\\$1");

/**
 * Filters (ending in a comma) that tone-map an HDR source for a still frame, or "" for SDR.
 * Frames the compositor draws are tone-mapped on the GPU instead (Compositor.uploadHdr).
 */
export function sdrStillFilters(media: { colorTransfer?: string; hdrPeakNits?: number }): string {
  const transfer = hdrTransferOf(media);
  if (!transfer) return "";
  return `scale=in_color_matrix=bt2020:out_range=pc,format=rgb48le,lut3d=file=${filterPath(hdrLutFile(transfer, media.hdrPeakNits))},format=yuv420p,`;
}
