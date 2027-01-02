// Draws every look in the catalog on the sample pictures, compares each with its approved picture
// (packages/renderer/test/approved) and lays them out on sheets. Used by scripts/gallery.mjs and by
// packages/renderer/test/gallery.test.ts.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as core from "@jamcut/core";
import { EngineHost, ffmpegPath } from "@jamcut/engine";
import { decodePng, difference, encodePng, halve, strip } from "./png.mjs";
import { greenA, maskA, noisyA, pictureA, pictureB } from "./sample.mjs";

export const APPROVED = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../packages/renderer/test/approved");

/** Catalogs that are not looks, and so have no picture. */
export const NOT_LOOKS = ["speedPresets", "beatDensities", "toolPanels"];
/** Items with nothing to draw: the "off" choices, and a LUT that needs a file of your own. */
const SKIP = new Set(["filters/none", "transitions/none", "maskTypes/none", "luts/custom", "textAnimations/none"]);

const CLIP = 2;
/** Graphics drivers round differently (GitHub's draws Denoise 1.03 away from ours), so tiny differences pass. */
const TOLERANCE = { mean: 1.5, share: 0.01 };
/** What one look may cost at 1080p on a real GPU. */
const BUDGET_MS = 4;
/** Without a GPU only the order of the times means something: warn about looks this many times the median. */
const SLOW_FACTOR = 10;

// Text is drawn with the fonts inside the app. The system's own fonts differ per computer, and so would the pictures.
const BUNDLED = { sans: "Inter", display: "Bebas Neue", serif: "Source Serif 4", mono: "IBM Plex Mono", slab: "Source Serif 4", handwritten: "Source Serif 4" };
const bundledFont = (style) => {
  const font = core.FONTS.find((f) => f.data.family === (style.fontFamily ?? "Helvetica Neue"));
  return { ...style, fontFamily: font?.data.builtIn ? font.data.family : BUNDLED[font?.category] ?? "Inter" };
};

const words = (text, start, end) => {
  const list = text.split(" ");
  const each = (end - start) / list.length;
  return list.map((w, i) => ({ text: w, start: start + i * each, end: start + (i + 1) * each }));
};
// Large, so a change to the letters is a change to much of the picture.
const text = (c, style, words = "Sample text") => core.addText(c, { text: words, start: 0, duration: CLIP, style: { ...style, maxWidthNorm: 1 }, transform: { scale: style.fontSizeNorm > 0.12 ? 1.2 : style.fontSizeNorm < 0.04 ? 3.5 : 2 } });

/** Per catalog: the moments to draw, and how to put an item on the clip (`s` holds the sample media and clip ids). */
const KINDS = {
  filters: { times: [1], apply: (c, item, s) => core.applyFilter(c, c.draft.elements[s.clip], item.id, 100) },
  adjustPresets: { times: [1], apply: (c, item, s) => core.setColorGrade(c, c.draft.elements[s.clip], item.data.grade) },
  luts: { times: [1], apply: (c, item, s) => core.applyLut(c, c.draft.elements[s.clip], { id: item.id, intensity: 100 }) },
  effects: {
    times: [0.1, 0.5, 0.9].map((p) => p * CLIP),
    apply: (c, item, s) => {
      const clip = c.draft.elements[s.clip];
      // Turned up, because its normal amount hardly shows at this size.
      const params = item.id === "sharpen" ? { amount: 100 } : item.data.requiresSubjectMask ? { maskStartSourceSeconds: 0 } : {};
      core.applyEffect(c, clip, { effectId: item.id, params, ...(item.data.requiresSubjectMask && { subjectMaskId: s.mask }) });
    },
  },
  transitions: {
    // One second long, centred on the cut.
    times: [0.25, 0.5, 0.75].map((p) => CLIP - 0.5 + p),
    apply: (c, item, s) => {
      core.addMediaToTimeline(c, c.draft.media[s.b], { durationSeconds: CLIP, transform: { fit: "cover" } });
      core.addTransition(c, { fromElementId: s.clip, type: item.id, durationSeconds: 1 });
    },
  },
  textPresets: {
    times: [1],
    apply: (c, item) => {
      const el = text(c, bundledFont(item.data.style));
      if (item.data.animation) core.setTextAnimation(c, el.id, item.data.animation);
      if (item.data.rotationDegrees) c.draft.elements[el.id].transform.rotationDegrees = item.data.rotationDegrees;
    },
  },
  captionStyles: {
    times: [0.3, 1.1, 1.7],
    apply: (c, item) => {
      const [el] = core.addCaptions(c, [{ start: 0, end: CLIP, words: words("This is how captions look", 0, CLIP) }], { styleId: item.id, highlightColor: item.data.highlightColor, styleOverrides: bundledFont(item.data.style) });
      Object.assign(c.draft.elements[el.id].transform, { scale: 2, y: 0.6 });
    },
  },
  textAnimations: {
    times: [0.1, 0.5, 0.9].map((p) => p * CLIP),
    apply: (c, item) => {
      const el = text(c, { fontFamily: "Inter", fontWeight: 800 });
      // Slowed down, so the moments above catch it on its way.
      core.setTextAnimation(c, el.id, { [item.data.slot]: { id: item.id, durationSeconds: 1.2 } });
    },
  },
  fonts: { times: [1], items: core.FONTS.filter((f) => f.data.builtIn), apply: (c, item) => text(c, { fontFamily: item.data.family, fontWeight: item.data.weights.at(-1), ...(item.category === "handwritten" && { fontSizeNorm: 0.1 }) }, item.tags?.includes("japanese") ? "こんにちは" : item.category === "languages" ? "Καλημέρα κόσμε" : undefined) },
  stickers: { times: [1], apply: (c, item) => core.addSticker(c, { stickerId: item.id, start: 0, duration: CLIP, transform: { scale: 0.6 } }) },
  shapes: { times: [1], apply: (c, item) => core.addShape(c, { shape: item.data.shape, start: 0, duration: CLIP, ...item.data.defaultSize, fillColor: "#FF3B5C" }) },
  maskTypes: { times: [1], apply: (c, item, s) => core.setMask(c, c.draft.elements[s.clip], { type: item.data.type }) },
  blendModes: {
    times: [1],
    apply: (c, item, s) => {
      const el = core.addMediaToTimeline(c, c.draft.media[s.b], { asOverlay: true, start: 0, durationSeconds: CLIP, transform: { fit: "cover" } });
      core.setBlendMode(c, c.draft.elements[el.id], item.id);
    },
  },
  splitScreenLayouts: {
    times: [1],
    apply: (c, _item, s) => {
      const el = core.addMediaToTimeline(c, c.draft.media[s.b], { asOverlay: true, start: 0, durationSeconds: CLIP });
      core.splitScreen(c, { elementIds: [s.clip, el.id], layout: "stack2", gap: 0.01, background: { type: "solid", color: "#101014" } });
    },
  },
};

/** Looks that need something particular to work on. */
const SOURCES = { "effects/chroma_key": "green", "effects/denoise": "noisy", "effects/sharpen": "noisy" };

/** Looks that come and go need their own moments, or their picture shows nothing. */
const TIMES = {
  "effects/glitch": [0.04, 0.62, 1.2],
  ...Object.fromEntries(core.EFFECTS_CATALOG.filter((e) => ["entrance", "exit"].includes(e.category)).map((e) => [`effects/${e.id}`, (e.category === "exit" ? [1.5, 1.65, 1.85] : [0.1, 0.3, 0.5])])),
  "effects/super_zoom": [0.1, 0.5, 1.9],
  "effects/zoom_bounce": [0.05, 0.25, 1.9],
  "effects/flash_pop": [0.02, 0.15, 0.5],
  "effects/grid_expand": [0.2, 0.5, 0.8],
  "effects/stack_collapse": [0.2, 0.5, 0.8],
  "effects/strobe": [0.1, 0.2, 0.5],
  "effects/subject_pulse": [0.05, 0.25, 0.5],
  "effects/negative_flash": [0.03, 0.12, 0.3],
  "effects/clone_slide": [0.1, 0.25, 1],
  "effects/amplify": [0.05, 0.3, 1],
  // Presets that may come with an animation: on the way in, or going round.
  ...Object.fromEntries(core.TEXT_PRESETS.filter((p) => ["Bold", "Clean", "Playful", "Mood", "Seasonal", "Promo"].includes(p.category)).map((p) => [`textPresets/${p.id}`, [0.15, 0.6, 1.3]])),
};

/** The building blocks of effect recipes (core/render/effectRecipes.ts): not in the catalog, but drawn and checked like looks. */
const PASSES = [
  ["transform_repeat", "pass.transform", { x: 0.2, scale: 0.6, rotation: 15, edge: "repeat" }],
  ["transform_mirror", "pass.transform", { x: 0.2, scale: 0.6, rotation: 15, edge: "mirror" }],
  ["transform_transparent", "pass.transform", { x: 0.1, scale: 0.6, rotation: 15, edge: "transparent" }],
  ["reveal_line", "pass.reveal", { progress: 0.5, shape: "line", angle: 30, softness: 0.2 }],
  ["reveal_circle", "pass.reveal", { progress: 0.5, shape: "circle", softness: 0.02 }],
  ["reveal_clock", "pass.reveal", { progress: 0.4, shape: "clock", softness: 0.02 }],
  ["reveal_noise", "pass.reveal", { progress: 0.5, shape: "noise", softness: 0.1 }],
  ["tile", "pass.tile", { columns: 3, rows: 3, gap: 0.05 }],
  ["tile_mirror", "pass.tile", { columns: 2, rows: 2, mirror: 1 }],
  ["overlay_mix", "pass.overlay", { color: "#FF3B5C", blend: "mix" }, 50],
  ["overlay_screen", "pass.overlay", { color: "#FF3B5C", blend: "screen" }, 80],
  ["overlay_multiply", "pass.overlay", { color: "#FF3B5C", blend: "multiply" }, 80],
  ["overlay_add", "pass.overlay", { color: "#FF3B5C", blend: "add" }, 80],
  ["rays", "pass.rays", { color: "#FFE9B0", x: 0.9, y: 0 }],
  ["particles", "pass.particles", { color: "#FFF4D0", density: 14, size: 0.6 }],
].map(([id, effectId, params, intensity = 100]) => ({ id, name: id.replaceAll("_", " "), category: "recipes", data: { effectId, params, intensity } }));
/** Transitions with settings changed, and building blocks for transitions. */
const MOVES = [
  ["wipe_diagonal_soft", "wipe_left", { angle: 30, softness: 60 }],
  ["slide_diagonal", "slide_left", { angle: 225 }],
  ["push_overshoot", "push_left", { angle: 0 }, "overshoot"],
  ["whip_down", "whip_pan", { angle: 90, blur: 100 }],
  ["zoom_spring", "zoom_out", { amount: 200 }, "spring"],
  ["cube", "pass.cube", {}],
].map(([id, type, params, easing]) => ({ id, name: id.replaceAll("_", " "), category: "settings", data: { type, params, easing } }));
KINDS.transitionSettings = {
  times: KINDS.transitions.times,
  items: MOVES,
  apply: (c, item, s) => {
    const { type, params, easing } = item.data;
    core.addMediaToTimeline(c, c.draft.media[s.b], { durationSeconds: CLIP, transform: { fit: "cover" } });
    core.addTransition(c, { fromElementId: s.clip, type, durationSeconds: 1, params, easing });
  },
};
/** Animations of letters, words and lines (core/render/textMotion.ts). */
KINDS.textMotion = {
  times: KINDS.textAnimations.times,
  items: [
    ...Object.entries(core.TEXT_RECIPES).filter(([id]) => id.startsWith("pass.")).map(([id, recipe]) => ({ id: id.replace("pass.", ""), data: { id, slot: recipe.lag ? "loop" : id.includes("fall") ? "out" : "in" } })),
    // Joined scripts and emoji are covered by text.test.ts: their fonts differ from machine to machine.
    { id: "accents_by_letter", data: { id: "pass.letters_rise", slot: "in", text: "office Żółć é" } },
    { id: "outline_by_letter", data: { id: "pass.letters_spin", slot: "in", style: { strokeColor: "#000000", strokeWidth: 0.12, shadowColor: "#FF3B5C", shadowBlur: 0.2, backgroundColor: "#2EB8FF" } } },
  ].map((i) => ({ name: i.id.replaceAll("_", " "), category: "pieces", ...i })),
  apply: (c, item) => {
    const el = text(c, { fontFamily: "Inter", fontWeight: 800, ...item.data.style });
    if (item.data.text) core.editText(c, el.id, item.data.text);
    core.setTextAnimation(c, el.id, { [item.data.slot]: { id: item.data.id, durationSeconds: 1.2 } });
  },
};
/** Options of the text style that no preset uses yet. */
KINDS.textLooks = {
  times: [1],
  items: Object.entries({
    gradient: { gradient: { colors: ["#FFE14D", "#FF3B5C", "#7C4DFF"], angle: 90 } },
    gradient_angled: { gradient: { colors: ["#4BFF7A", "#2EB8FF"], angle: 30 } },
    glows: { color: "#FFFFFF", extraShadows: [{ color: "#FF2EC4", blur: 0.15, offsetX: 0, offsetY: 0 }, { color: "#7C4DFF", blur: 0.45, offsetX: 0, offsetY: 0 }] },
    stacked_shadows: { extraShadows: [{ color: "#FF3B5C", blur: 0, offsetX: 0.05, offsetY: 0.05 }, { color: "#FFE14D", blur: 0, offsetX: 0.1, offsetY: 0.1 }, { color: "#2EB8FF", blur: 0, offsetX: 0.15, offsetY: 0.15 }] },
    two_outlines: { strokeColor: "#FF3B5C", strokeWidth: 0.06, outerStroke: { color: "#FFFFFF", width: 0.08 } },
    grain: { color: "#FFE14D", texture: { type: "grain", amount: 80 } },
    fuzzy: { color: "#FF6FB5", texture: { type: "fuzzy", amount: 80 } },
    drip: { color: "#4BFF7A", texture: { type: "drip", amount: 80 } },
    metal: { color: "#C0C8D8", texture: { type: "metal", amount: 90 } },
    scanlines: { color: "#7CFFB2", texture: { type: "scanlines", amount: 80 } },
    letter_tilt: { letterTilt: 12 },
    letter_offset: { letterOffset: 0.15 },
  }).map(([id, style]) => ({ id, name: id.replaceAll("_", " "), category: "options", data: { style } })),
  apply: (c, item) => text(c, { fontFamily: "Inter", fontWeight: 900, fontSizeNorm: 0.24, ...item.data.style }),
};
KINDS.passes = { times: [1], items: PASSES, apply: (c, item, s) => core.applyEffect(c, c.draft.elements[s.clip], item.data) };

const groupOf = (kind, item) => `${kind}-${(item.group ?? item.category).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;

/** Every look to draw: `{ key, kind, item, group, times }`. Throws for a catalog this file does not know. */
export function allLooks() {
  return [...core.CATALOG_KINDS.filter((kind) => !NOT_LOOKS.includes(kind)), "passes", "transitionSettings", "textMotion", "textLooks"].flatMap((kind) => {
    const def = KINDS[kind];
    if (!def) throw new Error(`scripts/gallery/looks.mjs does not know how to draw the "${kind}" catalog`);
    return (def.items ?? core.CATALOG[kind].items).map((item) => ({ key: `${kind}/${item.id}`, kind, item, group: groupOf(kind, item), times: TIMES[`${kind}/${item.id}`] ?? def.times, source: SOURCES[`${kind}/${item.id}`] ?? "a" })).filter((l) => !SKIP.has(l.key));
  });
}

export const approvedFile = (look) => path.join(APPROVED, `${look.key}.png`);

/** Whether two pictures count as the same look. */
export const sameLook = (d) => d.mean <= TOLERANCE.mean && d.share <= TOLERANCE.share;

/** Compare a drawn look with its approved picture: null when it matches, or why it does not. */
export function compare(look, small) {
  const file = approvedFile(look);
  if (!fs.existsSync(file)) return "has no approved picture";
  const d = difference(decodePng(fs.readFileSync(file)), small);
  return sameLook(d) ? null : `differs from its approved picture (mean ${d.mean.toFixed(2)}, ${(d.share * 100).toFixed(1)}% of pixels)`;
}

/** Linux computers differ in how they nudge letters onto the pixel grid. Turned off here, so text is drawn the same on all. */
const FONTCONFIG = `<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "fonts.dtd">
<fontconfig>
  <include ignore_missing="yes">/etc/fonts/fonts.conf</include>
  ${["pattern", "font"].map((target) => `<match target="${target}">
    <edit name="hinting" mode="assign"><bool>false</bool></edit>
    <edit name="autohint" mode="assign"><bool>false</bool></edit>
    <edit name="hintstyle" mode="assign"><const>hintnone</const></edit>
    <edit name="rgba" mode="assign"><const>none</const></edit>
  </match>`).join("\n  ")}
</fontconfig>
`;

/** Opens a project with the sample clip and returns how to draw looks on it. */
export async function openGallery() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "jamcut-gallery-"));
  const fontconfig = process.env.FONTCONFIG_FILE;
  process.env.FONTCONFIG_FILE = path.join(root, "fonts.conf");
  fs.writeFileSync(process.env.FONTCONFIG_FILE, FONTCONFIG);
  const host = EngineHost.create({ workspaceRoot: root });
  const save = (name, picture) => {
    const file = path.join(root, `${name}.png`);
    fs.writeFileSync(file, encodePng(picture));
    return file;
  };
  host.newProject({ name: "Gallery", canvas: { aspectRatio: "16:9", resolution: "720p" } });
  const maskVideo = path.join(root, "mask.mp4");
  execFileSync(ffmpegPath(), ["-v", "error", "-y", "-loop", "1", "-r", "30", "-i", save("mask", maskA()), "-t", String(CLIP), "-pix_fmt", "yuv420p", "-c:v", "libx264", "-qp", "0", maskVideo]);
  const { assets } = await host.importMedia([save("a", pictureA()), save("b", pictureB()), save("green", greenA()), save("noisy", noisyA()), maskVideo]);
  const [a, b, green, noisy, mask] = assets.map((m) => m.id);
  const clip = host.mutate("clip", "gallery", (c) => core.addMediaToTimeline(c, c.draft.media[a], { durationSeconds: CLIP, transform: { fit: "cover" } }).id).result;
  const sample = { a, b, green, noisy, mask, clip };

  const withLook = async (look, run, applied = true) => {
    if (look)
      host.mutate(look.key, "gallery", (c) => {
        c.draft.elements[clip].mediaId = sample[look.source];
        // Renamed too, so there is always a step to undo.
        c.draft.elements[clip].name = look.key;
        if (applied) KINDS[look.kind].apply(c, look.item, sample);
      });
    try {
      return await run();
    } finally {
      if (look) host.undo("gallery");
    }
  };
  const capture = async (look, time, opts) => {
    const shot = await host.render.captureFrame({ timeSeconds: time, format: "png", ...opts });
    if (shot.warnings.length) throw new Error(`${look?.key ?? "the plain clip"}: ${shot.warnings.join("; ")}`);
    const picture = opts.measure ? null : decodePng(fs.readFileSync(shot.path));
    fs.rmSync(shot.path, { force: true });
    return { picture, drawMs: shot.drawMs };
  };

  return {
    host,
    /** The look at each of its moments, side by side: full tiles for the sheet and a small copy to compare. */
    draw: (look) =>
      withLook(look, async () => {
        const frames = [];
        for (const t of look.times) frames.push((await capture(look, t, { shortSide: 180 })).picture);
        return { large: strip(frames), small: strip(frames.map(halve)) };
      }),
    /** The clip without any look, drawn like `like`. */
    plain: (like) =>
      withLook(
        like,
        async () => {
          const frames = [];
          for (const t of like.times) frames.push(halve((await capture(like, t, { shortSide: 180 })).picture));
          return strip(frames);
        },
        false,
      ),
    /** Milliseconds to draw one 1080p frame (null for the plain clip). */
    time: (look) => withLook(look, async () => (await capture(look, look ? look.times[Math.floor(look.times.length / 2)] : 1, { shortSide: 1080, measure: true })).drawMs),
    dispose: () => {
      host.dispose();
      if (fontconfig === undefined) delete process.env.FONTCONFIG_FILE;
      else process.env.FONTCONFIG_FILE = fontconfig;
      fs.rmSync(root, { recursive: true, force: true });
    },
  };
}

/** Which of `[{ key, ms }]` cost too much, as warnings. */
export function slowLooks(times, hasGpu) {
  const sorted = times.map((t) => t.ms).sort((x, y) => x - y);
  const limit = hasGpu ? BUDGET_MS : Math.max(BUDGET_MS, sorted[Math.floor(sorted.length / 2)] * SLOW_FACTOR);
  return times.filter((t) => t.ms > limit).map((t) => `${t.key} takes ${t.ms.toFixed(1)} ms per 1080p frame (limit here: ${limit.toFixed(1)} ms)`);
}
