// Records deterministic editing sessions from @jamcut/core using ParityRecorder so the Rust
// crates (crates/jamcut-core) can validate schema parsing, round-trip serialization, and future
// op replay against TypeScript outputs.
//
// Requires `npm run build` first so packages/core/dist and packages/engine/dist exist.
//
//   node scripts/parity/record.mjs           rewrite fixtures
//   node scripts/parity/record.mjs --check   fail if fixtures are out of date
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const outDir = path.join(root, "crates", "jamcut-core", "tests", "fixtures", "recordings");

const coreDist = path.join(root, "packages", "core", "dist", "index.js");
const parityDist = path.join(root, "packages", "engine", "dist", "parity.js");

if (!fs.existsSync(coreDist) || !fs.existsSync(parityDist)) {
  console.error("Missing dist output. Run `npm run build` before scripts/parity/record.mjs.");
  process.exit(1);
}

const core = await import(coreDist);
const { ParityRecorder } = await import(parityDist);

function runTx(project, ids, fn) {
  const ctx = new core.EditContext(project, ids, 1_700_000_000_000);
  const before = core.snapshotMain(project);
  const result = fn(ctx);
  core.finalize(ctx, before);
  // Validate every step against Zod so fixtures can never contain invalid schema state.
  core.ProjectSchema.parse(project);
  return { result, warnings: ctx.warnings };
}

function recordCoreOpsSession() {
  const ids = core.sequentialIds();
  const project = core.createProject({
    id: ids("prj"),
    name: "Parity Session",
    canvas: { aspectRatio: "16:9", resolution: "1080p", fps: 29.97, backgroundColor: "#111214" },
    now: 1_700_000_000_000,
    ids,
  });
  const recorder = new ParityRecorder("core_ops", core.SCHEMA_VERSION);

  const step = (tool, args, fn) => {
    const { result, warnings } = runTx(project, ids, fn);
    recorder.record({
      tool,
      args,
      ok: true,
      result: warnings.length ? { value: result, warnings } : result,
      project: structuredClone(project),
    });
    return result;
  };

  // 1. Add media assets (video, audio, image, plus two unused assets to test remove/purge).
  const video = {
    id: ids("med"),
    kind: "video",
    name: "intro.mp4",
    path: "/media/intro.mp4",
    durationSourceSeconds: 12.5,
    width: 1920,
    height: 1080,
    fps: 29.97,
    hasVideo: true,
    hasAudio: true,
    videoCodec: "h264",
    audioCodec: "aac",
    colorSpace: "bt709",
    colorTransfer: "bt709",
    audioChannels: 2,
    sampleRate: 48000,
    sizeBytes: 12_345_678,
    importedAt: 1_700_000_000_000,
  };
  const audio = {
    id: ids("med"),
    kind: "audio",
    name: "bed.wav",
    path: "/media/bed.wav",
    durationSourceSeconds: 30,
    hasVideo: false,
    hasAudio: true,
    audioCodec: "pcm_s16le",
    audioChannels: 2,
    sampleRate: 48000,
    sizeBytes: 5_760_000,
    importedAt: 1_700_000_000_000,
  };
  const image = {
    id: ids("med"),
    kind: "image",
    name: "logo.png",
    path: "/media/logo.png",
    width: 512,
    height: 512,
    hasVideo: true,
    hasAudio: false,
    sizeBytes: 42_000,
    importedAt: 1_700_000_000_000,
  };
  const unused1 = {
    id: ids("med"),
    kind: "image",
    name: "unused1.png",
    path: "/media/unused1.png",
    width: 100,
    height: 100,
    hasVideo: true,
    hasAudio: false,
    sizeBytes: 1_000,
    importedAt: 1_700_000_000_000,
  };
  const unused2 = {
    id: ids("med"),
    kind: "image",
    name: "unused2.png",
    path: "/media/unused2.png",
    width: 100,
    height: 100,
    hasVideo: true,
    hasAudio: false,
    sizeBytes: 2_000,
    importedAt: 1_700_000_000_000,
  };

  step("addMediaAssets", { count: 5 }, (ctx) => {
    core.addMediaFolder(ctx, "Footage");
    core.addMediaAssets(ctx, [video, audio, image, unused1, unused2]);
    return { mediaIds: [video.id, audio.id, image.id, unused1.id, unused2.id] };
  });

  // 2. Add clips to timeline.
  const mainClipId = step("addMediaToTimeline", { mediaId: video.id }, (ctx) => {
    return core.addMediaToTimeline(ctx, video, {}).id;
  });
  const imageClipId = step("addMediaToTimeline", { mediaId: image.id, asOverlay: true, start: 1.5, durationSeconds: 3 }, (ctx) => {
    return core.addMediaToTimeline(ctx, image, { asOverlay: true, start: 1.5, durationSeconds: 3 }).id;
  });
  const audioClipId = step("addMediaToTimeline", { mediaId: audio.id, start: 0, durationSeconds: 10, role: "music" }, (ctx) => {
    return core.addMediaToTimeline(ctx, audio, { start: 0, durationSeconds: 10, role: "music" }).id;
  });

  // 3. Add text overlay.
  const textId = step("addText", { text: "Hello Rust", start: 0.5, duration: 4 }, (ctx) => {
    return core.addText(ctx, { text: "Hello Rust", start: 0.5, duration: 4 }).id;
  });

  // 4. Split the main clip.
  const rightClipId = step("splitElement", { elementId: mainClipId, at: 5 }, (ctx) => {
    const right = core.splitElement(ctx, project.elements[mainClipId], 5);
    return right?.id ?? null;
  });

  // 5. Trim right clip end.
  step("trimEndTo", { elementId: rightClipId, time: 10 }, (ctx) => {
    return core.trimEndTo(ctx, project.elements[rightClipId], 10);
  });

  // 6. Move text overlay.
  step("moveElement", { elementId: textId, start: 1 }, (ctx) => {
    return core.moveElement(ctx, project.elements[textId], { start: 1, snap: false });
  });

  // 7. Transform & keyframes (including a grade keyframe).
  step("setTransformAndKeyframes", { elementId: imageClipId }, (ctx) => {
    const el = project.elements[imageClipId];
    core.setTransform(ctx, el, { x: 0.75, y: 0.25, scale: 0.6, rotationDegrees: 15, fit: "contain" });
    core.setKeyframe(ctx, el, { property: "opacity", offsetSeconds: 0, value: 0, easing: { type: "easeInOut" } });
    core.setKeyframe(ctx, el, { property: "opacity", offsetSeconds: 1, value: 1, easing: { type: "linear" } });
    core.setKeyframe(ctx, el, { property: "grade.exposure", offsetSeconds: 0, value: 20, easing: { type: "cubicBezier", bezier: [0.25, 0.1, 0.25, 1] } });
    return { ok: true };
  });

  // 8. Markers and beat markers.
  step("addMarkers", {}, (ctx) => {
    core.addMarker(ctx, { timeSeconds: 0, name: "Intro", kind: "chapter", color: "#5fd39a" });
    core.addMarker(ctx, { timeSeconds: 5, name: "Check audio level", kind: "note" });
    core.addBeatMarker(ctx, 2.5, 0.8);
    core.setBrief(ctx, "Parity verification session.");
    return { markers: project.markers.length, beats: project.beatMarkers.length };
  });

  // 9. Compound clip creation, in-place sequence edit, and rename.
  const compound = step("createCompound", { elementIds: [mainClipId, rightClipId], name: "Opening" }, (ctx) => {
    return core.createCompound(ctx, [mainClipId, rightClipId], { name: "Opening" });
  });

  step("editCompoundInPlace", { sequenceId: compound.sequenceId }, (ctx) => {
    core.inSequence(ctx, compound.sequenceId, (sub) => {
      core.addText(sub, { text: "Inside compound", start: 0, duration: 2 });
    });
    core.renameSequence(ctx, compound.sequenceId, "Opening Cut");
    return { sequenceId: compound.sequenceId };
  });

  // 10. Rename element & media ops (relink, remove, purge).
  step("mediaAndRenameOps", { elementId: audioClipId, relinkId: image.id, removeId: unused1.id }, (ctx) => {
    core.renameElement(ctx, audioClipId, "Main Bed");
    core.relinkMedia(ctx, image.id, "/relinked/logo_v2.png");
    core.removeMedia(ctx, unused1.id);
    const purged = core.purgeUnusedMedia(ctx);
    return { purged };
  });

  return {
    name: "core_ops.json",
    content: JSON.stringify(recorder.toJSON(), null, 2) + "\n",
    finalProject: JSON.stringify(recorder.toJSON().steps.at(-1).project, null, 2) + "\n",
  };
}

const session = recordCoreOpsSession();
const files = [
  { filePath: path.join(outDir, session.name), content: session.content },
  { filePath: path.join(outDir, "project_snapshot.json"), content: session.finalProject },
];

const check = process.argv.includes("--check");
let stale = false;
for (const { filePath, content } of files) {
  const rel = path.relative(root, filePath);
  if (check) {
    const current = fs.existsSync(filePath) ? fs.readFileSync(filePath, "utf8") : "";
    if (current !== content) {
      console.error(`${rel} is out of date: run node scripts/parity/record.mjs`);
      stale = true;
    } else {
      console.log(`${rel} matches @jamcut/core`);
    }
  } else {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, content);
    console.log(`wrote ${rel}`);
  }
}

if (stale) process.exit(1);
