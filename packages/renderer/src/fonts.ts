import { FONTS, fontStandIn, preferStandIns, usesStandIn, type Scene, type UserFont } from "@jamcut/core";

const bundled = new Set(FONTS.filter(({ data }) => data.builtIn).map(({ data }) => data.family));
/** Catalog system fonts have a chosen fallback stack, so a missing one is expected on some systems. */
const catalog = new Set(FONTS.map(({ data }) => data.family));

/** Imported font files registered with the page, by file path. */
const registered = new Map<string, Promise<void>>();
const userFamilies = new Map<string, Set<string>>();
const failed = new Set<string>();
// A font file the person imported wins over the stand-in of the same name.
const android = typeof navigator !== "undefined" && /Android/.test(navigator.userAgent);
preferStandIns((family) => android && !userFamilies.has(family));
let generation = 0;

/** Bumped whenever an imported face finishes loading, so text drawn with a fallback is redrawn. */
export function fontGeneration(): number {
  return generation;
}

/**
 * Register font files imported into the workspace (once per file), so text can use them in the
 * preview, the render host and the browser build alike. `read` returns the file's bytes.
 */
export function registerUserFonts(fonts: UserFont[], read: (file: string) => Uint8Array): void {
  for (const font of fonts) {
    if (registered.has(font.file)) continue;
    const files = userFamilies.get(font.family) ?? new Set();
    files.add(font.file);
    userFamilies.set(font.family, files);
    registered.set(font.file, (async () => {
      const bytes = new Uint8Array(read(font.file)); // own buffer: Node may hand back a view into a shared pool
      const face = new FontFace(font.family, bytes, { weight: font.weight, style: font.italic ? "italic" : "normal" });
      await face.load();
      document.fonts.add(face);
      generation++;
    })().catch(() => {
      failed.add(font.family);
    }));
  }
}

/** Bundled faces that have been loaded, as CSS font strings. */
const loaded = new Set<string>();

const availability = new Map<string, boolean>();
/** Whether a family resolves to a real face here: measured against two generic fallbacks. */
function familyAvailable(family: string): boolean {
  const hit = availability.get(family);
  if (hit !== undefined) return hit;
  const ctx = new OffscreenCanvas(8, 8).getContext("2d")!;
  const sample = "mmmmmmmmmlli1WQ@#";
  const width = (font: string) => {
    ctx.font = `48px ${font}`;
    return ctx.measureText(sample).width;
  };
  const quoted = `"${family.replace(/"/g, "")}"`;
  const result = width(`${quoted}, monospace`) !== width("monospace") || width(`${quoted}, serif`) !== width("serif");
  availability.set(family, result);
  return result;
}

/**
 * Canvas text metrics are fixed at draw time, so wait for the same faces in preview and export:
 * bundled and imported fonts. Returns warnings for families this machine does not have.
 */
export async function loadSceneFonts(scene: Pick<Scene, "layers">): Promise<string[]> {
  const pending = new Set<string>();
  const waits: Promise<void>[] = [];
  const families = new Set<string>();
  for (const layer of scene.layers) {
    if (layer.kind !== "text" && layer.kind !== "caption") continue;
    const { fontFamily, fontWeight, italic } = layer.style;
    families.add(fontFamily);
    const files = userFamilies.get(fontFamily);
    if (files) for (const file of files) waits.push(registered.get(file)!);
    const standIn = fontStandIn(fontFamily);
    const face = bundled.has(fontFamily) ? fontFamily : standIn && !files && (usesStandIn(fontFamily) || !familyAvailable(fontFamily)) ? standIn : undefined;
    if (!face) continue;
    const weights = new Set([fontWeight]);
    if (layer.kind === "text") {
      for (const range of layer.emphasis) {
        if (range.fontWeight !== undefined) weights.add(range.fontWeight);
      }
    }
    for (const weight of weights) {
      const font = `${italic ? "italic" : "normal"} ${weight} 16px "${face}"`;
      // Not document.fonts.check(): Chromium can answer true for a face it has not loaded, and the
      // first text would then be drawn with a fallback font.
      if (!loaded.has(font)) pending.add(font);
    }
  }
  await Promise.all([...waits, ...[...pending].map((font) => document.fonts.load(font).then(() => void loaded.add(font), () => {}))]);
  const warnings: string[] = [];
  for (const family of families) {
    if (catalog.has(family)) continue;
    if (failed.has(family)) warnings.push(`The imported font "${family}" could not be loaded; its text uses a fallback font`);
    else if (!userFamilies.has(family) && !familyAvailable(family)) warnings.push(`The font "${family}" is not installed on this machine; its text uses a fallback font. Import the font file (importFont) to use it here.`);
  }
  return warnings;
}
