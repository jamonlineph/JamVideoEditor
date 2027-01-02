import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { EngineHost, loadSettings, visionBackend } from "@jamcut/engine";
import { validateProject } from "@jamcut/core";
import { allTools, createMcpServer, unwrap } from "../src/index.js";
import { MEDIA_DIR, canSpeak, haveWhisper, transcriptionReady, rgbAt, speakerFixtures, speechClip, tempWorkspace, testMedia, visionFixtures } from "../../engine/test/media.js";
import { execFileSync } from "node:child_process";

/** Transcription needs whisper.cpp and its model; subject detection needs the Apple Vision helper (macOS). */
// Apple Vision on a Mac with the helper built, else the ONNX models (cached in .test-media; null offline).
const visionModels = visionBackend() === "apple" ? null : await visionFixtures();
if (visionModels) process.env.JAMCUT_MODEL_DIR = visionModels.modelDir;
const haveVision = visionBackend() === "apple" || !!visionModels;
// whisper.cpp, or Whisper base as ONNX (same JAMCUT_MODEL_DIR).
const canTranscribe = await transcriptionReady();
const fullStack = canTranscribe && canSpeak && haveVision;
const NEEDS_FULL_STACK = ["transcribeClip", "get_transcript", "edit", "auto_edit", "generateCaptions"];
const NEEDS_VISION = ["detectSubjects", "trackObject", "addStickerFromCutout", "applySubjectEffect", "autoReframe"];

let host: EngineHost;
let client: Client;
const called = new Set<string>();

type Json = Record<string, any>;

async function call(name: string, args: Json = {}): Promise<Json> {
  called.add(name);
  const waitSeconds = args.waitSeconds ?? args.wait_seconds;
  const options = typeof waitSeconds === "number" ? { timeout: (waitSeconds + 30) * 1000 } : undefined;
  const res = unwrap(await client.callTool({ name, arguments: args }, undefined, options));
  if (!res.ok) throw new Error(`${name} failed: ${JSON.stringify(res.value)}`);
  if (host.isOpen) expect(validateProject(host.project)).toEqual([]);
  return res.value as Json;
}

async function callError(name: string, args: Json = {}): Promise<Json> {
  called.add(name);
  const res = unwrap(await client.callTool({ name, arguments: args }));
  expect(res.ok).toBe(false);
  return res.value as Json;
}

beforeAll(async () => {
  host = EngineHost.create({ workspaceRoot: tempWorkspace("mcp"), validate: true });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createMcpServer(host).connect(b);
  client = new Client({ name: "vitest", version: "1" });
  await client.connect(a);
});

afterAll(async () => {
  await client.close();
  host.dispose();
});

describe("MCP tool surface", () => {
  it("lists every registered tool with schemas and annotations", async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(allTools().map((t) => t.name).sort());
    const del = tools.find((t) => t.name === "delete")!;
    expect(del.annotations?.destructiveHint).toBe(true);
    const caps = tools.find((t) => t.name === "getCapabilities")!;
    expect(caps.annotations?.readOnlyHint).toBe(true);
    const split = tools.find((t) => t.name === "splitAt")!;
    expect((split.inputSchema.properties as Json).times).toBeDefined();
  });

  it("returns typed errors", async () => {
    const e1 = await callError("clips");
    expect(e1.error.code).toBe("NO_PROJECT_OPEN");
    const e2 = await callError("openProject", { projectId: "prj_missing" });
    expect(e2.error.code).toBe("PROJECT_NOT_FOUND");
  });

  it("applies looks to several clips at once, remembers what was used, and saves items", async () => {
    const { projectId } = await call("newProject", { name: "Looks" });
    const media = testMedia();
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) ids.push((await call("addMedia", { path: media.clipA })).elementId);
    const colors = () => ids.map((id) => (host.project.elements[id] as { color: { filter?: { id: string }; lut?: { id: string } } }).color);
    const effects = (id: string) => (host.project.elements[id] as { effects: { effectId: string }[] }).effects.map((e) => e.effectId);
    const step = async (name: string, args: Record<string, unknown>) => {
      const v = host.session.version;
      await call(name, args);
      expect(host.session.version).toBe(v + 1);
    };
    await step("applyFilter", { elementIds: ids, filterId: "moody", intensity: 40 });
    expect(colors().map((c) => c.filter)).toEqual(ids.map(() => ({ id: "moody", intensity: 40 })));
    await step("applyLUT", { elementIds: ids, lutId: "sony_slog3_sgamut3_to_rec709" });
    expect(colors().every((c) => c.lut?.id === "sony_slog3_sgamut3_to_rec709")).toBe(true);
    await step("applyEffect", { elementIds: ids, effectId: "glow" });
    await call("applyEffect", { elementId: ids[0], effectId: "blur" });
    expect(ids.map(effects)).toEqual([["glow", "blur"], ["glow"], ["glow"]]);
    await step("applyEffect", { elementIds: ids, effectId: "none" });
    expect(ids.map(effects)).toEqual([[], [], []]);
    await step("addTransition", { everyCut: true, type: "dissolve", durationSeconds: 0.3 });
    expect(host.project.transitions.map((t) => [t.fromElementId, t.type])).toEqual([[ids[0], "dissolve"], [ids[1], "dissolve"]]);
    await step("addTransition", { everyCut: true, type: "none" });
    expect(host.project.transitions).toEqual([]);
    const { elementId: layer } = await call("addAdjustmentLayer", { start: 0, duration: 1, effectId: "vignette" });
    expect(effects(layer)).toEqual(["vignette"]);

    const state = await call("appState");
    expect(state.recent).toMatchObject({ filters: ["moody"], luts: ["sony_slog3_sgamut3_to_rec709"], effects: ["vignette", "blur", "glow"], transitions: ["dissolve"] });
    const v = host.session.version;
    await call("saveLibraryItem", { kind: "filters", id: "moody" });
    await call("saveLibraryItem", { kind: "effects", id: "glow" });
    expect((await call("saveLibraryItem", { kind: "effects", id: "glow", saved: false })).saved).toEqual([]);
    await expect(call("saveLibraryItem", { kind: "filters", id: "nope" })).rejects.toThrow();
    await expect(call("saveLibraryItem", { kind: "sounds", id: "music/../../settings.json" })).rejects.toThrow();
    expect(host.session.version).toBe(v);
    // Kept in the workspace, so they are there after a restart.
    expect(loadSettings(host.paths).saved.filters).toEqual(["moody"]);
    await call("closeProject");
    await call("deleteProject", { projectId });
  });

  it("reaches what only the device can do through the open editor", async () => {
    expect(await call("deviceFeatures")).toEqual({ device: null, features: [] });
    const file = path.join(host.paths.root, "share me.txt");
    fs.writeFileSync(file, "hello");
    await callError("shareFile", { path: file });

    const asked: { command: string; args: Record<string, unknown> }[] = [];
    const detach = host.attachUi(({ id, command, args }) => {
      asked.push({ command, args });
      const answers: Record<string, unknown> = { deviceFeatures: { device: "android", features: ["share", "save"] }, checkDeviceLink: { result: { editor: true, other: false } }, shareFile: { result: true }, saveToDevice: { result: "Movies/JamCut Studio" } };
      host.resolveUi(id, command in answers, answers[command]);
    });
    try {
      expect(await call("deviceFeatures", { checkLink: true })).toEqual({ device: "android", features: ["share", "save"], link: { editor: true, other: false } });
      await call("shareFile", { path: file });
      expect(await call("saveToDevice", { path: file })).toEqual({ folder: "Movies/JamCut Studio" });
      expect(asked.slice(2)).toEqual([{ command: "shareFile", args: { path: file } }, { command: "saveToDevice", args: { path: file } }]);
      // Only files of the workspace leave it.
      await callError("shareFile", { path: "/etc/hostname" });
      await callError("saveToDevice", { path: path.join(host.paths.root, "missing.mp4") });
      expect(asked).toHaveLength(4);
    } finally {
      detach();
    }
  });

  it("composes caption edits in scope and replaces or resets presets in one undo step", async () => {
    const { projectId } = await call("newProject", { name: "Styling" });
    const { elementId: title } = await call("addText", { text: "Title", start: 0, duration: 2, presetId: "label_black" });
    const { elementIds: [first, second] } = await call("addCaptions", {
      styleId: "clean",
      segments: [
        { start: 0, end: 1, words: [{ text: "First", start: 0, end: 1 }] },
        { start: 1, end: 2, words: [{ text: "Second", start: 1, end: 2 }] },
      ],
    });
    await call("setTextStyle", { elementIds: [first], fontSizeNorm: 0.08, color: "#ABCDEF" });
    const before = host.session.version;
    await call("setTextStyle", { elementIds: [first, second], fontFamily: "Bebas Neue", fontWeight: 400 });
    expect(host.session.version).toBe(before + 1);
    expect(host.project.elements[first]).toMatchObject({ styleOverrides: { fontFamily: "Bebas Neue", fontSizeNorm: 0.08, color: "#ABCDEF" } });
    expect(host.project.elements[second]).toMatchObject({ styleOverrides: { fontFamily: "Bebas Neue", fontWeight: 400 } });
    await call("undo");
    expect(host.project.elements[first]).toMatchObject({ styleOverrides: { fontSizeNorm: 0.08, color: "#ABCDEF" } });
    expect(host.project.elements[second]).toMatchObject({ styleOverrides: {} });

    await call("setCaptionStyle", { elementIds: [first], styleId: "bold", usePresetHighlight: true });
    expect(host.project.elements[first]).toMatchObject({ styleId: "bold", styleOverrides: {}, highlightColor: "#FFE14D" });
    expect(host.project.elements[second]).toMatchObject({ styleId: "clean" });
    await call("setTextStyle", { elementIds: [first], color: "#ABCDEF" });
    await call("setCaptionHighlightColor", { elementIds: [first], color: "#123456" });
    const rich = { gradient: { colors: ["#FF0000", "#0000FF"], angle: 90 }, texture: { type: "metal", amount: 60 } };
    await call("setTextStyle", { elementIds: [first], ...rich });
    expect(host.project.elements[first]).toMatchObject({ styleOverrides: rich });
    await call("setTextStyle", { elementIds: [first], reset: true });
    expect(host.project.elements[first]).toMatchObject({ styleId: "bold", styleOverrides: {}, highlightColor: "#FFE14D" });

    await call("applyTextPreset", { elementId: title, presetId: "classic", replaceStyle: true });
    expect((host.project.elements[title] as { style: Record<string, unknown> }).style).not.toHaveProperty("backgroundColor");
    await call("setTextStyle", { elementIds: [title], fontFamily: "Bebas Neue" });
    await call("setTextStyle", { elementIds: [title], reset: true });
    expect(host.project.elements[title]).toMatchObject({ presetId: "classic", style: { fontFamily: "Helvetica Neue" } });
    await call("deleteProject", { projectId });
  });

  it("changes opacity and sound of several clips in one undo step", async () => {
    const { projectId } = await call("newProject", { name: "Batch" });
    const ids: string[] = [];
    for (let i = 0; i < 3; i++) ids.push((await call("addMedia", { path: testMedia().clipA })).elementId);
    await call("setOpacity", { elementId: ids[1], opacity: 0.9 });
    const field = (key: string) => ids.map((id) => (host.project.elements[id] as unknown as Json)[key]);
    const before = host.project;
    const version = host.session.version;

    // A repeated id counts once.
    await call("setOpacity", { elementIds: [...ids, ids[0]], opacity: 0.4 });
    expect(field("opacity")).toEqual([0.4, 0.4, 0.4]);
    expect(host.session.version).toBe(version + 1);
    await call("undo");
    expect(field("opacity")).toEqual([1, 0.9, 1]);
    expect(host.project).toEqual(before);

    const sound = await call("setSound", { elementIds: ids, muted: true, volume: 0.5 });
    expect(sound.elements).toEqual(ids.map((elementId) => ({ elementId, volume: 0.5, volumeDb: -6.021, muted: true })));
    await call("undo");
    expect(host.project).toEqual(before);

    // All or nothing: one unknown clip leaves the others alone.
    for (const [tool, args] of [["setOpacity", { opacity: 0.2 }], ["setSound", { muted: true }]] as const) {
      expect((await callError(tool, { ...args, elementIds: [ids[0], "nope"] })).error.code).toBe("ELEMENT_NOT_FOUND");
      expect((await callError(tool, { ...args, elementId: ids[0], elementIds: ids })).error.code).toBe("INVALID_ARGUMENT");
    }
    expect(host.project).toEqual(before);
    // The full session below counts the projects it made itself.
    await call("closeProject");
    await call("deleteProject", { projectId });
  });

  it("drives every tool through a full editing session", { timeout: 300_000 }, async () => {
    const m = testMedia();
    fs.copyFileSync(m.clipA, path.join(host.paths.inbox, "talk.mp4"));

    // Discovery, catalog, style guide, inbox.
    const caps = await call("getCapabilities");
    expect(caps.toolCount).toBe(allTools().length);
    // Every tool is marked once: home tools work with no project open, editor tools are about the open one.
    expect([...caps.screens.home, ...caps.screens.editor].sort()).toEqual(allTools().map((t) => t.name).sort());
    expect(caps.screens.home).toContain("newProject");
    expect(caps.screens.editor).toContain("split");
    expect(caps.planned.every((p: Json) => p.phase >= 4)).toBe(true);
    expect(caps.rendering.effects).toContain("blur");
    await call("appState");
    expect((await call("listCatalogKinds")).kinds.length).toBeGreaterThan(10);
    expect((await call("listCatalog", { kind: "captionStyles", query: "box" })).total).toBe(7);
    expect((await call("getCatalogItem", { kind: "luts", id: "apple_log_to_rec709" })).data.vendor).toBe("Apple");
    expect((await call("get_style_guide")).markdown).toMatch(/Style Guide/);
    await call("save_style_guide", { markdown: "# Style\n- Captions bold\n" });
    expect((await call("list_inbox", { probe: true })).files[0].probe.kind).toBe("video");

    // Projects.
    const created = await call("create_project", { name: "Talk", files: ["talk.mp4"], brief: "A quick tip" });
    const p1 = created.projectId;
    const second = await call("newProject", { name: "Scratch", canvas: { aspectRatio: "1:1" } });
    await call("renameProject", { projectId: second.projectId, name: "Scratch 2" });
    expect((await call("togglePin", { projectId: second.projectId })).pinned).toBe(true);
    expect((await call("toggleFavorite", { projectId: second.projectId })).favorite).toBe(true);
    expect((await call("projects", { filter: "pinned" })).projects.length).toBe(1);
    await call("openProject", { projectId: p1 });
    await call("deleteProject", { projectId: second.projectId });
    expect((await call("projects")).projects.length).toBe(1);
    const overview = await call("get_project");
    expect(overview.brief).toBe("A quick tip");
    expect(overview.clips.length).toBe(1);
    await call("setBrief", { brief: "A quick tip for beginners" });
    const clipA = overview.clips[0].id as string;

    // Media panel and placement.
    const imported = await call("importToMediaPanel", { paths: [m.clipB, m.music, m.photo] });
    const [medB, medMusic, medPhoto] = imported.addedIds as string[];
    const thumbnail = await call("mediaThumbnail", { mediaId: medB, sourceSeconds: 0.5 });
    expect(fs.statSync(thumbnail.path).size).toBeGreaterThan(0);
    expect((await call("mediaThumbnail", { mediaId: medB, sourceSeconds: 0.6 })).path).toBe(thumbnail.path);
    const folder = await call("createMediaFolder", { name: "B-roll" });
    expect(folder.folder.name).toBe("B-roll");
    expect((await call("mediaPanel", { filter: "video", unreferencedOnly: true })).total).toBe(1);
    const placed = await call("addMediaPanelItemsToTimeline", { mediaIds: [medB] });
    const proxyJob = await call("generateEditingProxies", { mediaIds: [medB] });
    const proxyResult = await call("editingProxyStatus", { jobId: proxyJob.jobId, waitSeconds: 20 });
    expect(proxyResult.status).toBe("done");
    expect((await call("cancelEditingProxies", { jobId: proxyJob.jobId })).status).toBe("done");
    const editingCache = await call("editingCacheStatus");
    expect(editingCache.proxyBytes).toBeGreaterThan(0);
    expect(editingCache.proxies[medB]).toMatchObject({ width: 960, height: 540 });
    expect(fs.existsSync(editingCache.proxies[medB].path)).toBe(true);
    const clearedCache = await call("clearEditingCache", { scope: "proxies" });
    expect(clearedCache.removedBytes).toBe(editingCache.proxyBytes);
    expect(fs.existsSync(editingCache.proxies[medB].path)).toBe(false);
    expect(fs.existsSync(m.clipB)).toBe(true);
    const clipB = placed.elementIds[0];
    const music = (await call("addMedia", { mediaId: medMusic, role: "music", start: 0 })).elementId;
    const overlay = (await call("addOverlay", { mediaId: medPhoto, start: 1, durationSeconds: 2 })).elementId;
    const adj = (await call("addAdjustmentLayer", { start: 0, duration: 2, filterId: "warm", grade: { contrast: 10 } })).elementId;
    const scrim = (await call("addShape", { shape: "scrim", start: 0, duration: 3 })).elementId;
    const text = (await call("addText", { text: "Three tips", start: 0, duration: 2, presetId: "headline" })).elementId;
    const sticker = (await call("addSticker", { stickerId: "star", start: 1, duration: 1 })).elementId;

    // Inspection.
    expect((await call("clips")).items.map((c: Json) => c.id)).toEqual([clipA, clipB]);
    expect((await call("elements", { type: "text" })).items[0].text).toBe("Three tips");
    expect((await call("tracks")).tracks[0].kind).toBe("main");
    expect((await call("state", { omit: ["media"] })).project.media).toBeUndefined();
    expect((await call("getCanvas")).pixelSize).toEqual({ width: 1080, height: 1920 });
    expect((await call("getElement", { elementId: clipA, time: 1 })).evaluated.x).toBe(0.5);
    await call("setSelection", { elementIds: [clipA] });
    await call("setPlayhead", { seconds: 1 });
    expect((await call("tools")).panels.some((p: Json) => p.id === "speed")).toBe(true);
    expect((await call("selectTool", { toolId: "transform" })).activeTool).toBe("transform");
    expect((await call("rippleState")).magnetEnabled).toBe(true);
    await call("setRippleTiers", { tier2RippleEnabled: true });
    await call("setCanvas", { aspectRatio: "4:5" });
    const musicTrack = host.project.elements[music].trackId;
    await call("setTrackFlags", { trackId: musicTrack, muted: true });

    // Cutting and trimming.
    const right = (await call("split", { elementId: clipA, time: 3 })).rightId;
    const splits = await call("splitAt", { times: [0.5, 1.0, 1.5], elementIds: [clipA] });
    expect(splits.splits).toBe(3);
    await call("trim", { elementId: right, side: "right", deltaSeconds: 0.5 });
    const rEl = host.project.elements[right];
    await call("trimStart", { elementId: right, time: rEl.start + 0.2 });
    await call("trimEnd", { elementId: right, time: host.project.elements[right].start + 1.8 });
    expect((await call("slipClip", { elementId: right, deltaSourceSeconds: 0.1 })).appliedDeltaSourceSeconds).toBeCloseTo(0.1);
    {
      const before = structuredClone(host.project.elements);
      expect((await call("rollEdit", { elementId: clipA, deltaSeconds: 0.1 })).appliedDeltaSeconds).toBeCloseTo(0.1);
      expect(host.project.elements[clipA].duration).toBeCloseTo(before[clipA].duration + 0.1);
      expect(host.project.elements[right]).toEqual(before[right]);
      await call("undo");
      expect(host.project.elements).toEqual(before);
    }
    const tr = await call("addTransition", { fromElementId: clipA, type: "dissolve", durationSeconds: 0.2 });
    const wipe = await call("addTransition", { fromElementId: clipA, type: "wipe_left", durationSeconds: 0.2, params: { angle: 90 }, easing: "overshoot" });
    expect(wipe.transition).toMatchObject({ params: { angle: 90 }, easing: "overshoot" });
    await call("addTransition", { fromElementId: clipA, type: "dissolve", durationSeconds: 0.2 });
    expect(tr.transition.durationSeconds).toBeCloseTo(0.2);

    // Arrangement.
    const moved = await call("move", { elementId: text, start: 3, snap: false });
    expect(moved.start).toBe(3);
    await call("moveToLayer", { elementId: sticker, direction: "up" });
    await call("reorderClip", { elementId: clipB, toIndex: 0 });
    await call("convertToOverlay", { elementId: clipB });
    await call("convertToMain", { elementId: clipB, index: 0 });
    const dup = (await call("duplicate", { elementId: overlay })).elementId;
    {
      // Groups, locks and aligning, each one undo step.
      const before = structuredClone(host.project.elements);
      const at = (id: string) => host.project.elements[id];
      const { groupId, elementIds } = await call("groupClips", { elementIds: [text, sticker] });
      expect(elementIds.sort()).toEqual([text, sticker].sort());
      expect((await call("elements", { type: "text" })).items[0].groupId).toBe(groupId);
      const { movedSeconds } = await call("moveElements", { elementIds: [text, sticker], deltaSeconds: 2, dx: 0.1, dy: -0.1 });
      expect(movedSeconds).toBe(2);
      for (const id of [text, sticker]) {
        const [was, is] = [before[id], at(id)] as unknown as { start: number; transform: { x: number; y: number } }[];
        expect(is.start).toBeCloseTo(was.start + 2);
        expect(is.transform.x).toBeCloseTo(was.transform.x + 0.1);
        expect(is.transform.y).toBeCloseTo(was.transform.y - 0.1);
      }
      const copies = (await call("duplicate", { elementIds: [text, sticker] })).elementIds as string[];
      expect(copies).toHaveLength(2);
      expect(at(copies[0]).groupId).toBe(at(copies[1]).groupId);
      expect(at(copies[0]).groupId).not.toBe(groupId);
      await call("undo");
      await call("undo");
      expect(at(text).start).toBe(before[text].start);

      await call("setClipLock", { elementIds: [text], locked: true });
      const refused = await callError("trim", { elementId: text, side: "right", deltaSeconds: 0.5 });
      expect(refused.error.code).toBe("ELEMENT_LOCKED");
      expect(refused.error.message).toMatch(/setClipLock/);
      await call("setClipLock", { elementIds: [text], locked: false });

      const place = (id: string) => (at(id) as unknown as { transform: { x: number; y: number } }).transform;
      await call("alignElements", { elementIds: [text, sticker], edge: "left" });
      // Both reach the left edge: the title is wider, so its middle is further in.
      expect(place(sticker).x).toBeGreaterThan(0.02);
      expect(place(text).x).toBeGreaterThan(place(sticker).x);
      const left = place(text).x;
      await call("alignElements", { elementIds: [text], edge: "right" });
      expect(place(text).x + left).toBeCloseTo(1, 1);
      expect((await call("ungroupClips", { elementIds: [sticker] })).elementIds.sort()).toEqual([text, sticker].sort());
      for (let i = 0; i < 6; i++) await call("undo");
      expect(host.project.elements).toEqual(before);
    }
    {
      const mediaId = Object.values(host.project.media).find((x) => x.kind === "video")!.id;
      const sample = await call("sampleSourceColor", { mediaId, u: 0.5, v: 0.5, sourceSeconds: 0.5 });
      expect(sample.color).toMatch(/^#[0-9A-F]{6}$/);
    }
    {
      const ws = await call("workspaceSummary", { recentExports: 2 });
      expect(ws.bytes.projects).toBeGreaterThan(0);
      expect(Array.isArray(ws.recentExports)).toBe(true);
    }
    {
      const intro = (await call("addMarker", { timeSeconds: 0, name: "Intro", kind: "chapter" })).marker;
      const note = (await call("addMarker", { timeSeconds: 1, name: "check audio" })).marker;
      await call("updateMarker", { markerId: note.id, kind: "chapter", name: "Main part", color: "#5fd39a" });
      expect((await call("listMarkers", { kind: "chapter" })).markers).toHaveLength(2);
      const chapters = await call("exportChapters", { save: true });
      expect(chapters.text).toBe("0:00 Intro\n0:01 Main part");
      expect(chapters.warnings.length).toBeGreaterThan(0);
      expect(fs.readFileSync(chapters.path, "utf8")).toContain("0:00 Intro");
      await call("removeMarker", { markerId: intro.id });
      await call("removeMarker", { markerId: note.id });
      expect(host.project.markers).toEqual([]);
    }
    {
      const target = host.project.tracks[0].elementIds.map((id) => host.project.elements[id]).find((e) => e.type === "video")!;
      const before = host.project.tracks[0].elementIds.length;
      const frozen = await call("freezeFrame", { elementId: target.id, atSeconds: target.start + Math.min(0.5, target.duration / 2), durationSeconds: 1.5 });
      const still = host.project.elements[frozen.elementId];
      expect(still.type).toBe("image");
      expect(still.duration).toBeCloseTo(1.5);
      expect(host.project.tracks[0].elementIds.length).toBe(before + 2);
      expect(fs.existsSync(host.project.media[frozen.mediaId].path)).toBe(true);
      await call("undo");
      expect(host.project.tracks[0].elementIds.length).toBe(before);
    }
    {
      const target = host.project.tracks[0].elementIds.map((id) => host.project.elements[id]).find((e) => e.type === "video")!;
      const job = await call("stabilizeClip", { elementId: target.id, strength: 30, waitSeconds: 300 });
      expect(job.status, JSON.stringify(job.error)).toBe("done");
      const stab = (host.project.elements[target.id] as { stabilization?: { mediaId: string; strength: number } }).stabilization!;
      expect(stab.strength).toBe(30);
      const copy = host.project.media[stab.mediaId];
      expect(copy.name).toMatch(/^Stabilized: /);
      expect(copy.durationSourceSeconds).toBeCloseTo(host.project.media[(target as { mediaId: string }).mediaId].durationSourceSeconds!, 1);
      // A second run with the same strength reuses the cached copy.
      await call("stabilizeClip", { elementId: target.id, off: true });
      expect((host.project.elements[target.id] as { stabilization?: unknown }).stabilization).toBeUndefined();
      const started = await call("stabilizeClip", { elementId: target.id, strength: 30, waitSeconds: 0 });
      const again = await call("jobStatus", { jobId: started.jobId, waitSeconds: 300 });
      expect(again.result.cached).toBe(true);
      expect(again.result.stabilizedMediaId).toBe(stab.mediaId);
      await call("undo");
    }
    {
      const target = host.project.tracks[0].elementIds.map((id) => host.project.elements[id]).find((e) => e.type === "video")!;
      expect((await callError("smoothSlowMotion", { elementId: target.id })).error.message).toMatch(/not slowed down/);
      await call("setSpeed", { elementId: target.id, rate: 0.5 });
      expect(await call("smoothSlowMotion", { elementId: target.id, estimate: true })).toMatchObject({ seconds: expect.any(Number), bytes: expect.any(Number) });
      const job = await call("smoothSlowMotion", { elementId: target.id, waitSeconds: 120 });
      expect(job.status, JSON.stringify(job.error)).toBe("done");
      const { smooth } = host.project.elements[target.id] as { smooth?: { mediaId: string; fps: number } };
      expect(host.project.media[smooth!.mediaId].name).toMatch(/^Smooth: /);
      expect(smooth!.fps).toBe(host.project.canvas.fps * 2);
      await call("smoothSlowMotion", { elementId: target.id, off: true });
      expect((host.project.elements[target.id] as { smooth?: unknown }).smooth).toBeUndefined();
      for (let i = 0; i < 3; i++) await call("undo");
      expect(host.project.elements[target.id]).toEqual(target);
    }
    {
      const mainBefore = host.project.tracks[0].elementIds.length;
      const copied = await call("copyElements", { elementIds: [clipB, overlay] });
      expect(copied.count).toBe(2);
      const pasted = (await call("pasteElements", { atSeconds: 0 })).elementIds as string[];
      expect(pasted).toHaveLength(2);
      expect(host.project.tracks[0].elementIds.length).toBe(mainBefore + 1);
      expect(host.project.tracks[0].elementIds[0]).toBe(pasted[0]);
      expect(host.project.elements[pasted[1]].start).toBeGreaterThanOrEqual(0);
      const cut = await call("copyElements", { elementIds: pasted, cut: true });
      expect(cut.removedIds).toEqual(expect.arrayContaining(pasted));
      expect(host.project.tracks[0].elementIds.length).toBe(mainBefore);
      await call("undo");
      expect(host.project.elements[pasted[0]]).toBeDefined();
      await call("redo");
    }
    const audio = (await call("extractAudio", { elementId: clipB })).audioElementId;
    expect(host.project.elements[audio].type).toBe("audio");
    await call("replaceElementMedia", { elementId: dup, mediaId: medB });
    expect(host.project.elements[dup].type).toBe("video");

    // Transform, keyframes, masks, speed.
    expect((await call("getTransform", { elementId: overlay })).transform.fit).toBe("contain");
    await call("setTransform", { elementId: overlay, x: 0.3, y: 0.3, scale: 0.5, rotationDegrees: 10 });
    await call("setTransforms", { items: [{ elementId: overlay, x: 0.4 }, { elementId: sticker, y: 0.2 }] });
    await call("setTransformKeyframe", { elementId: overlay, property: "scale", offsetSeconds: 0, value: 0.5 });
    await call("setTransformKeyframes", {
      items: [
        { elementId: overlay, property: "scale", offsetSeconds: 1.5, value: 0.8, easing: { type: "easeOut" } },
        { elementId: overlay, property: "opacity", offsetSeconds: 0, value: 0 },
        { elementId: overlay, property: "opacity", offsetSeconds: 0.5, value: 1 },
      ],
    });
    await call("setKeyframeEasing", { elementId: overlay, property: "scale", offsetSeconds: 0, easing: { type: "cubicBezier", bezier: [0.2, 0, 0.2, 1] } });
    const tf = await call("getTransform", { elementId: overlay, time: host.project.elements[overlay].start + 0.75 });
    expect(tf.evaluated.scale).toBeGreaterThan(0.5);
    await call("removeTransformKeyframe", { elementId: overlay, property: "opacity", all: true });
    await call("setCrop", { elementId: dup, left: 0.1, top: 0, right: 0.1, bottom: 0 });
    await call("clearCrop", { elementId: dup });
    await call("setFlip", { elementId: dup, horizontal: true });
    await call("setOpacity", { elementId: dup, opacity: 0.8 });
    await call("setBlendMode", { elementId: dup, blendMode: "screen" });
    expect(host.project.elements[dup]).toMatchObject({ blendMode: "screen" });
    expect((await call("setMask", { elementId: dup, type: "ellipse", feather: 0.2 })).mask.type).toBe("ellipse");
    const ss = await call("splitScreen", { elementIds: [clipA], background: "solid", backgroundColor: "#101010" });
    expect(ss.panelIds.length).toBe(2);
    await call("setSpeed", { elementId: clipB, rate: 2 });
    await call("setSpeedCurve", { elementId: clipB, preset: "HERO" });
    await call("setReversed", { elementId: clipB, reversed: true });

    // Color.
    expect((await call("getColor", { elementId: clipB })).color.grade.contrast).toBe(0);
    expect((await call("setColorGrade", { elementId: clipB, contrast: 20, presetId: "brighten" })).grade.exposure).toBe(15);
    await call("setColorWheel", { elementId: clipB, wheel: "shadows", hue: 200, intensity: 30 });
    await call("setHSL", { elementId: clipB, band: "orange", saturation: -20 });
    await call("setCurve", { elementId: clipB, channel: "luma", points: [{ x: 0, y: 0.05 }, { x: 0.5, y: 0.55 }, { x: 1, y: 1 }] });
    await call("applyFilter", { elementId: adj, filterId: "moody", intensity: 50 });
    await call("applyLUT", { elementId: clipB, lutId: "sony_slog3_sgamut3cine_to_rec709" });
    {
      const fx = (await call("applyEffect", { elementId: clipB, effectId: "vignette", intensity: 40 })).effect;
      expect(fx.effectId).toBe("vignette");
      const strobe = await call("applyEffect", { elementId: clipB, effectId: "strobe", params: { frequency: 8 } });
      expect(strobe.warnings.join(" ")).toContain("epilepsy");
      expect((await call("applyEffect", { elementId: clipB, effectId: "strobe", instanceId: strobe.effect.instanceId, params: { frequency: 2 } })).warnings ?? []).toEqual([]);
      await call("applyEffect", { elementId: clipB, effectId: "strobe", instanceId: strobe.effect.instanceId, intensity: 0 });
      const timing = { mode: "out", seconds: 0.4, easing: "spring" };
      expect((await call("applyEffect", { elementId: clipB, effectId: "vignette", instanceId: fx.instanceId, timing })).effect).toMatchObject({ intensity: 40, timing });
      expect((await call("applyEffect", { elementId: clipB, effectId: "vignette", instanceId: fx.instanceId, timing: null })).effect.timing).toBeUndefined();
      const beat = (await call("applyEffect", { elementId: clipB, effectId: "zoom_pulse", timing: { mode: "beat", every: 2 } })).effect;
      expect(beat.timing).toEqual({ mode: "beat", every: 2 });
      await call("undo");
      // Color sliders and effect settings animate through the same keyframe tools.
      const start = host.project.elements[clipB].start;
      await call("setTransformKeyframes", {
        items: [
          { elementId: clipB, property: "grade.exposure", offsetSeconds: 0, value: -40 },
          { elementId: clipB, property: "grade.exposure", offsetSeconds: 1, value: 40 },
          { elementId: clipB, property: `effect.${fx.instanceId}.intensity`, offsetSeconds: 0, value: 0 },
          { elementId: clipB, property: `effect.${fx.instanceId}.intensity`, offsetSeconds: 1, value: 100 },
        ],
      });
      const mid = (await call("getElement", { elementId: clipB, time: start + 0.5 })).evaluated;
      expect(mid["grade.exposure"]).toBeCloseTo(0);
      expect(mid[`effect.${fx.instanceId}.intensity`]).toBeCloseTo(50);
      expect(mid["grade.contrast"]).toBeUndefined();
      await callError("setTransformKeyframe", { elementId: clipB, property: "grade.sparkle", offsetSeconds: 0, value: 1 });
      await call("removeTransformKeyframe", { elementId: clipB, property: "grade.exposure", all: true });
      await call("removeTransformKeyframe", { elementId: clipB, property: `effect.${fx.instanceId}.intensity`, all: true });
    }

    // Text.
    await call("editText", { elementId: text, text: "Three quick tips" });
    {
      const fontFile = fileURLToPath(new URL("../../renderer/fonts/bebas-neue.woff2", import.meta.url));
      const imported = await call("importFont", { path: fontFile, family: "Brand Display" });
      expect(imported.family).toBe("Brand Display");
      expect((await call("listUserFonts")).families).toContain("Brand Display");
      await call("setTextFont", { elementId: text, fontFamily: "Brand Display" });
      expect((host.project.elements[text] as { style: { fontFamily: string } }).style.fontFamily).toBe("Brand Display");
      expect((await call("removeFont", { family: "Brand Display" })).removed).toHaveLength(1);
      expect((await call("listUserFonts")).families).not.toContain("Brand Display");
    }
    await call("setTextFont", { elementId: text, fontFamily: "Futura", fontWeight: 800 });
    await call("setTextStyle", { elementId: text, color: "#FFE14D", fontSizeNorm: 0.08 });
    await call("setTextPosition", { elementId: text, preset: "top" });
    await call("setEmphasis", { elementId: text, ranges: [{ startChar: 0, endChar: 5, color: "#FF3B5C" }] });
    await call("applyTextPreset", { elementId: text, presetId: "label_black" });
    await call("setTextAnimation", { elementId: text, in: { id: "pop_in" }, out: { id: "fade_out" } });
    await call("setTextAnimation", { elementId: text, in: { id: "karaoke", durationSeconds: 1, params: { color: "#00FF00" } } });
    expect((host.project.elements[text] as { animation: unknown }).animation).toMatchObject({ in: { id: "karaoke", durationSeconds: 1, params: { color: "#00FF00" } } });
    for (const params of [{ speed: 1 }, { color: 5 }]) expect(JSON.stringify(await callError("setTextAnimation", { elementId: text, in: { id: "karaoke", params } }))).toContain("etting");
    expect(JSON.stringify(await callError("setTextAnimation", { elementId: text, out: { id: "slide_out", params: { angle: 999 } } }))).toContain("goes from");

    // A caption becomes a title that knows when its words are spoken; one undo brings it back.
    const spoken = (await call("addCaptions", { segments: [{ start: 5, end: 6, words: [{ text: "so", start: 5, end: 5.3 }, { text: "good", start: 5.6, end: 6 }] }], styleId: "karaoke" })).elementIds[0];
    const [made] = (await call("convertCaptionsToTitles", { elementIds: [spoken] })).elementIds;
    expect(host.project.elements[made]).toMatchObject({ type: "text", text: "so good", wordTimes: [0, 0.6] });
    await call("undo");
    expect(host.project.elements[spoken].type).toBe("caption");
    await call("undo");

    // Captions.
    const caps1 = await call("addCaptions", {
      segments: [
        { start: 0.2, end: 1.4, words: [{ text: "hey", start: 0.2, end: 0.5 }, { text: "there", start: 0.6, end: 1.0 }, { text: "friends", start: 1.0, end: 1.4 }] },
        { start: 1.5, end: 2.2, words: [{ text: "listen", start: 1.5, end: 2.2 }] },
      ],
    });
    const [c1, c2] = caps1.elementIds;
    expect((await call("captions")).items.length).toBe(2);
    await call("editCaption", { elementId: c1, wordId: "w2", text: "there," });
    const c3 = (await call("splitCaption", { elementId: c1, beforeWordId: "w3" })).newElementId;
    await call("mergeCaptions", { elementIds: [c1, c3] });
    await call("setCaptionStyle", { styleId: "word_highlight_box_2" });
    await call("setCaptionHighlights", { elementId: c2, wordIds: ["w1"] });
    await call("setCaptionHighlightColor", { color: "#4BFF7A" });
    expect((await call("captions")).items[0].styleId).toBe("word_highlight_box_2");

    await call("setCaptionLayout", { elementIds: [c1, c2], wordsPerLine: 2, linesPerPage: 1, highlightWords: false });
    for (const id of [c1, c2]) expect(host.project.elements[id]).toMatchObject({ wordsPerLine: 2, linesPerPage: 1, highlightWords: false });
    await call("undo");
    expect(host.project.elements[c2]).not.toHaveProperty("wordsPerLine");
    await call("redo");

    // Looks saved from one title or caption and given to another, in any project.
    const plain = (await call("addText", { text: "Plain", start: 0, duration: 1 })).elementId;
    const { styleId } = await call("saveTextStyle", { elementId: text, name: "Brand" });
    await call("applyTextStyle", { styleId, elementId: plain });
    const look = (id: string) => { const { style, animation } = host.project.elements[id] as { style: unknown; animation: unknown }; return { style, animation }; };
    expect(look(plain)).toEqual(look(text));
    expect(host.project.elements[plain]).toMatchObject({ text: "Plain" });
    await call("undo");
    expect(look(plain)).not.toEqual(look(text));
    await call("undo");
    const fromCaption = await call("saveTextStyle", { elementId: c1, name: "Spoken" });
    await call("setCaptionLayout", { elementIds: [c2], wordsPerLine: null, linesPerPage: null, highlightWords: true });
    expect(host.project.elements[c2]).not.toHaveProperty("highlightWords");
    await call("applyTextStyle", { styleId: fromCaption.styleId, elementIds: [c2] });
    expect(host.project.elements[c2]).toMatchObject({ styleId: "word_highlight_box_2", highlightColor: "#4BFF7A", wordsPerLine: 2, highlightWords: false });
    // The same name replaces, and the list is in the workspace, so it is there after a restart.
    expect((await call("saveTextStyle", { elementId: text, name: "brand" })).styleId).toBe(styleId);
    expect((await call("listTextStyles")).styles.map((s: Json) => s.name)).toEqual(["brand", "Spoken"]);
    expect(loadSettings(host.paths).textStyles.map((s) => s.id)).toEqual([styleId, fromCaption.styleId]);
    await call("removeTextStyle", { styleId });
    expect((await call("listTextStyles")).styles.length).toBe(1);
    await callError("applyTextStyle", { styleId, elementId: text });

    // Teleprompter.
    expect((await call("openTeleprompter", { fontSize: 64 })).teleprompterOpen).toBe(true);
    expect((await call("setTeleprompterText", { text: "Hook. Tip one. Tip two." })).words).toBe(5);

    // Audio.
    expect((await call("setSound", { elementId: music, volumeDb: -6 })).volume).toBeCloseTo(0.501, 3);
    await call("setVoiceEnhance", { elementId: audio, reduceNoise: 60, enhanceVoice: 40 });
    await call("setDucking", { elementId: music, amountDb: -15 });
    await call("setFade", { elementId: music, fadeInSeconds: 0.5, fadeOutSeconds: 1 });
    const marker = (await call("addBeatMarker", { time: 1.25 })).marker;
    expect((await call("beatMarkers")).markers.length).toBe(1);
    await call("removeBeatMarker", { markerId: marker.id });
    await call("setBeatDensity", { density: "medium" });
    expect((await call("setExportSettings", { codec: "hevc", quality: "max" })).exportSettings.codec).toBe("hevc");

    // Audio analysis (Phase 3).
    const lufs = await call("loudness", { elementId: music });
    expect(lufs.integratedLufs).toBeLessThan(-5);
    expect(lufs.truePeakDbtp).toBeLessThan(0);
    const levels = await call("audioLevels", { mediaId: medMusic, maxPoints: 50 });
    expect(levels.envelope.rmsDb.length).toBeLessThanOrEqual(50);
    expect(levels.timeBase).toBe("source");
    expect((await call("findPauses", { mediaId: medMusic })).count).toBe(0);
    const mixPauses = await call("findPauses", { minSilenceSeconds: 0.2 });
    expect(mixPauses.timeBase).toBe("timeline");
    const qp = await call("quietPoint", { time: 1, windowSeconds: 0.2 });
    expect(Math.abs(qp.time - 1)).toBeLessThanOrEqual(0.2 + 1e-6);
    const onsets = await call("audioOnsets", { mediaId: medMusic });
    expect(onsets.bpm).toBeNull();
    const beats = await call("audioOnsets", { elementId: music, addBeatMarkers: true });
    expect(beats.warnings ?? []).toEqual(expect.any(Array));
    expect(Array.isArray((await call("audioChords", { mediaId: medMusic })).chords)).toBe(true);
    const spectrum = await call("audioSpectrum", { mediaId: medMusic });
    expect(spectrum.hums.map((h: Json) => Math.round(h.frequencyHz))).toContain(220); // the test tone is a steady 220 Hz sine
    const processed = await call("processAudio", { elementId: music, normalizeLufs: -16, highpassHz: 60 });
    expect(processed.loudnessAfter.integratedLufs).toBeCloseTo(-16, 0);
    expect(host.project.elements[music].type === "audio" && host.project.elements[music].mediaId).toBe(processed.mediaId);

    // Frame server: images come back as MCP image content, not just paths.
    called.add("captureFrame");
    const frameRaw = await client.callTool({ name: "captureFrame", arguments: { time: 1, shortSide: 360 } });
    const content = frameRaw.content as { type: string; mimeType?: string; data?: string }[];
    expect(content.map((c) => c.type)).toEqual(["text", "image"]);
    expect(content[1].mimeType).toBe("image/jpeg");
    expect(Buffer.from(content[1].data!, "base64").subarray(0, 2).toString("hex")).toBe("ffd8");
    expect((frameRaw.structuredContent as Json)._images).toBeUndefined();
    const sheet = await call("frameSheet", { count: 4, columns: 4, returnImage: false });
    expect(sheet.times).toHaveLength(4);
    expect((await call("captureSourceFrames", { elementId: clipB, count: 3, returnImage: false })).timesSourceSeconds).toHaveLength(3);
    expect((await call("view_media", { file: "talk.mp4", count: 4, returnImage: false })).kind).toBe("video");
    const preview = await call("previewVideo", { to: 1, shortSide: 180, waitSeconds: 120 });
    expect(preview.status, JSON.stringify(preview.error)).toBe("done");
    expect(preview.output.frames).toBe(30);
    expect((await call("previewVideoStatus")).jobId).toBe(preview.jobId);
    expect((await call("previewVideoFrames", { count: 2, returnImage: false })).times).toHaveLength(2);
    expect((await call("view_render", { count: 2, returnImage: false })).jobId).toBe(preview.jobId);
    const exported = await call("export", { to: 0.5, waitSeconds: 120 });
    expect(exported.status, JSON.stringify(exported.error)).toBe("done");
    expect(exported.output.path.startsWith(host.paths.outbox)).toBe(true);
    expect(exported.output.codec).toBe("hevc");
    expect((await call("exportStatus")).jobId).toBe(exported.jobId);
    const rendered = await call("render", { quality: "preview", wait_seconds: 120 });
    expect(rendered.status).toBe("done");
    expect(rendered.output.durationSeconds).toBeCloseTo(rendered.timelineSeconds, 1);
    const running = await call("previewVideo", { shortSide: 1080 });
    expect((await call("cancelRender", { jobId: running.jobId })).status).toBe("cancelled");

    // History and revisions.
    const rev = (await call("saveRevision", { label: "first pass" })).revision.number;
    expect((await call("revisions")).revisions.length).toBe(1);
    const before = host.project;
    const v = host.session.version;
    await call("delete", { elementIds: [scrim, sticker] });
    await call("undo", { expectedVersion: v + 1 });
    expect(host.project).toEqual(before);
    await call("redo");
    const stale = await callError("setOpacity", { elementId: dup, opacity: 0.5, expectedVersion: 1 });
    expect(stale.error.code).toBe("VERSION_CONFLICT");
    const reverted = await call("revert", { revision: rev });
    expect(host.project).toEqual(before);
    expect(reverted.backupRevision).toBe(2);
    expect((await call("saveProject", { revisionLabel: "checkpoint" })).revision.number).toBe(3);
    expect((await call("closeProject")).closedProjectId).toBe(p1);

  });

  it.runIf(haveVision)("drives the vision tools on a moving object", { timeout: 300_000 }, async () => {
    const m = testMedia();
    await call("newProject", { name: "Vision", canvas: { aspectRatio: "16:9", resolution: "720p" } });
    const medObject = (await call("importToMediaPanel", { paths: [m.object] })).media[0].id;
    const obj = (await call("addMedia", { mediaId: medObject })).elementId;
    expect((await call("detectShots", { elementId: obj })).shotCount).toBe(1);
    expect((await call("detectCuts", { mediaId: medObject })).cuts).toEqual([]);
    const subjects = await call("detectSubjects", { elementId: obj, perSecond: 1 });
    expect(subjects.frames.every((f: Json) => f.primary?.kind === "salient")).toBe(true);
    const tracked = await call("trackObject", { elementId: obj, box: { x: 0.125, y: 0.333, w: 0.1875, h: 0.333 }, perSecond: 10 });
    expect(tracked.lost).toBe(false);
    const sticker = await call("addStickerFromCutout", { elementId: obj, kind: "subject" });
    expect(host.project.elements[sticker.elementId].type).toBe("sticker");
    const fx = await call("applySubjectEffect", { elementId: obj, effectId: "outline", kind: "subject", color: "#FF00FF", waitSeconds: 120 });
    expect(fx.status, JSON.stringify(fx.error)).toBe("done");
    const reframed = await call("autoReframe", { elementIds: [obj], mode: "static", aspectRatio: "9:16" });
    expect(reframed.clips[0].result).toBe("static");
    expect(reframed.canvas.aspectRatio).toBe("9:16");
  });

  it.runIf(fullStack)("drives the transcript, speech and autopilot tools", { timeout: 300_000 }, async () => {
    const speech = speechClip();
    const m = testMedia();
    await call("newProject", { name: "Phase 4", canvas: { aspectRatio: "16:9", resolution: "720p" } });
    const imp = await call("importToMediaPanel", { paths: [speech, m.object] });
    const [medSpeech] = imp.addedIds as string[];
    await call("addMediaPanelItemsToTimeline", { mediaIds: [medSpeech] });

    // Transcript workflow.
    const tr = await call("transcribeClip", { waitSeconds: 110 });
    expect(tr.status, JSON.stringify(tr.error)).toBe("done");
    const text = await call("get_transcript");
    expect(text.transcript).toMatch(/#1 Here/);
    expect(text.fillers.length).toBe(haveWhisper ? 2 : 1); // the ONNX base model drops the "uh"
    const edited = await call("edit", { ops: [{ op: "remove_retakes" }, { op: "remove_fillers" }, { op: "remove_silences" }] });
    // One repeated take is found on the device, and the later one is kept.
    expect(edited.results[0]).toMatchObject({ op: "remove_retakes", method: "heuristic" });
    expect(edited.results[0].retakes).toHaveLength(1);
    expect(edited.results[0].retakes[0].removed).toMatch(/^second/i);
    expect(edited.revisionBefore).toBeGreaterThan(0);
    const caps = await call("generateCaptions", { style: "bold", maxWords: 3 });
    expect(caps.captions).toBeGreaterThan(5);
    const auto = await call("auto_edit", { zoomScale: 1.1, wait_seconds: 120 });
    expect(auto.status, JSON.stringify(auto.error)).toBe("done");
    expect(auto.result.ops.map((o: Json) => o.op)).toContain("auto_zoom");

    // Speech and autopilot.
    expect((await call("ttsVoices", { locale: "en" })).count).toBeGreaterThan(0);
    const tts = await call("applyTextToSpeech", { text: "Three quick tips.", start: 0 });
    expect(host.project.elements[tts.elementId].type).toBe("audio");
    expect(tts.durationSeconds).toBeGreaterThan(0.5);
    expect((await call("list_autopilot_jobs")).folder).toBe(host.paths.autoEdit);
  });

  it("drives shot detection and text to speech on any platform", { timeout: 120_000 }, async () => {
    const m = testMedia();
    await call("newProject", { name: "Portable", canvas: { aspectRatio: "16:9", resolution: "720p" } });
    const imp = await call("importToMediaPanel", { paths: [m.object, m.clipA] });
    const [medObject] = imp.addedIds as string[];
    const obj = (await call("addMedia", { mediaId: medObject })).elementId;
    expect((await call("detectShots", { elementId: obj })).shotCount).toBe(1);
    expect((await call("detectCuts", { mediaId: medObject })).cuts).toEqual([]);
    expect((await call("list_autopilot_jobs")).folder).toBe(host.paths.autoEdit);
    if (canSpeak) {
      expect((await call("ttsVoices", { locale: "en" })).count).toBeGreaterThan(0);
      const tts = await call("applyTextToSpeech", { text: "Three quick tips.", start: 0 });
      expect(host.project.elements[tts.elementId].type).toBe("audio");
      expect(tts.durationSeconds).toBeGreaterThan(0.5);
    } else {
      // Without a system voice the tools say so instead of crashing.
      expect(JSON.stringify(await callError("ttsVoices"))).toMatch(/not available/i);
      expect(JSON.stringify(await callError("applyTextToSpeech", { text: "Hello" }))).toMatch(/not available/i);
    }
    // Tools that need software this machine lacks answer with a clear error, never a hang.
  });

  it("drives the desktop-app support tools", { timeout: 120_000 }, async () => {
    // Playback mix for the app's audio clock, cached per project version.
    const mix = await call("previewAudio");
    expect(fs.existsSync(mix.path)).toBe(true);
    expect(mix.version).toBe(host.session.version);
    expect((await call("previewAudio")).path).toBe(mix.path);
    // Waveform peaks for timeline clips.
    const audioMedia = Object.values(host.project.media).find((m) => m.hasAudio)!;
    const wave = await call("waveform", { mediaId: audioMedia.id, pointsPerSecond: 20 });
    expect(wave.peaks.length).toBeGreaterThan(10);
    expect(Math.max(...wave.peaks)).toBeGreaterThan(0.01);
    // Settings the app's home screen edits.
    const settings = await call("getSettings");
    expect(settings.shortcutMap).toBe("edits");
    // What this computer can do, so the app can grey out the rest.
    expect(settings.features).toEqual({ transcription: true, speech: canSpeak, vision: true });
    expect((await call("updateSettings", { shortcutMap: "premiere", minSilenceSeconds: 0.4 })).shortcutMap).toBe("premiere");
    expect((await call("getSettings")).minSilenceSeconds).toBe(0.4);
    await call("updateSettings", { shortcutMap: "edits" });
    expect((await call("setShortcut", { action: "split", key: "s" })).shortcuts.split).toBe("s");
    expect(JSON.stringify(await callError("setShortcut", { action: "copy", key: "s" }))).toContain("split");
    expect(JSON.stringify(await callError("setShortcut", { action: "copy", key: "Meta+w" }))).toContain("already uses");
    expect((await call("setShortcut", { action: "copy", key: "s", replace: true })).shortcuts).toMatchObject({ copy: "s", split: "" });
    expect((await call("getSettings")).shortcuts.copy).toBe("s");
    expect((await call("resetShortcuts", { action: "copy" })).shortcuts.copy).toBe("Meta+c");
    expect((await call("resetShortcuts")).shortcuts.split).toBe("Meta+b");
    // Voiceover recording needs the desktop app (tested end to end in apps/desktop/test).
    expect(JSON.stringify(await callError("startVoiceoverRecording", { preRollSeconds: 0 }))).toContain("desktop app");
    expect(JSON.stringify(await callError("stopVoiceoverRecording"))).toContain("desktop app");
  });

  it("adds parts of several files in one step, and estimates the export", async () => {
    const m = testMedia();
    await call("newProject", { name: "Parts" });
    const added = await call("addClips", { clips: [{ path: m.clipA, sourceInSourceSeconds: 2, sourceDurationSourceSeconds: 2 }, { path: m.photo }, { path: m.music, sourceDurationSourceSeconds: 3 }] });
    expect(added.elementIds).toHaveLength(3);
    const [part, photo, music] = added.elementIds.map((id: string) => host.project.elements[id]);
    expect(part).toMatchObject({ start: 0, duration: 2, sourceInSourceSeconds: 2, sourceDurationSourceSeconds: 2 });
    expect(photo.start).toBe(2);
    expect(music).toMatchObject({ type: "audio", duration: 3 });
    // The file is whole, so the clip can be made longer again.
    await call("trim", { elementId: part.id, side: "right", deltaSeconds: -1 });
    expect(host.project.elements[part.id].duration).toBe(3);
    await call("undo");
    await call("undo");
    expect(Object.keys(host.project.elements)).toHaveLength(0);
    await call("redo");
    await call("setExportSettings", { resolution: "2K" });
    const estimate = await call("estimateExport");
    expect(estimate.bytes).toBeGreaterThan((await call("estimateExport", { preset: "fast-1080p" })).bytes);
    await call("setExportSettings", { format: "gif" });
    expect((await call("estimateExport")).bytes).toBeNull();
  });

  it("exports captions as SRT and VTT and imports them back", async () => {
    await call("newProject", { name: "Subtitles" });
    await call("addCaptions", {
      segments: [
        { start: 0.5, end: 1.5, words: [{ text: "Hello", start: 0.5, end: 1 }, { text: "there", start: 1, end: 1.5 }] },
        { start: 2, end: 3.25, words: [{ text: "General", start: 2, end: 3.25 }] },
      ],
    });
    const outDir = path.join(host.paths.root, "subs-out");
    const srt = await call("exportSubtitles", { outputDir: outDir });
    expect(srt.cues).toBe(2);
    expect(fs.readFileSync(srt.path, "utf8")).toBe("1\n00:00:00,500 --> 00:00:01,500\nHello there\n\n2\n00:00:02,000 --> 00:00:03,250\nGeneral\n");
    const again = await call("exportSubtitles", { outputDir: outDir });
    expect(again.path).not.toBe(srt.path);
    const vtt = await call("exportSubtitles", { outputDir: outDir, format: "vtt", from: 1 });
    expect(fs.readFileSync(vtt.path, "utf8")).toContain("00:00:00.000 --> 00:00:00.500");

    await call("newProject", { name: "Subtitles back" });
    const before = host.session.version;
    const imported = await call("importSubtitles", { path: srt.path, offsetSeconds: 10 });
    expect(imported.elementIds).toHaveLength(2);
    expect(host.session.version).toBe(before + 1);
    const caps = Object.values(host.project.elements).filter((e) => e.type === "caption");
    expect(caps.map((c) => [c.start, c.duration])).toEqual([[10.5, 1], [12, 1.25]]);
    await call("undo");
    expect(JSON.stringify(await callError("exportSubtitles", {}))).toContain("no captions");
    expect(JSON.stringify(await callError("importSubtitles", { path: path.join(outDir, "missing.srt") }))).toContain("No subtitle file");
  });

  it("finds who speaks when and names the speakers", { timeout: 180_000 }, async () => {
    const fx = await speakerFixtures();
    await call("newProject", { name: "Interview" });
    const photo = (await call("importToMediaPanel", { paths: [testMedia().photo] })).media[0].id;
    // Media without sound fails inside the job, before any model is needed.
    const bad = await call("diarizeSpeakers", { mediaIds: [photo], waitSeconds: 30 });
    expect(bad.status).toBe("failed");
    expect(bad.error.message).toContain("no audio");
    expect(await call("getSpeakers")).toEqual({ speakers: [], media: [] });
    expect(await call("renameSpeaker", { speaker: 1, name: "Host" })).toEqual({ speaker: 1, name: "Host" });
    if (!fx) return; // offline: the model and the recording cannot be fetched
    process.env.JAMCUT_MODEL_DIR = fx.modelDir;
    const talk = (await call("importToMediaPanel", { paths: [fx.twoSpeakers] })).media[0].id;
    await call("addMedia", { mediaId: talk });
    const job = await call("diarizeSpeakers", { waitSeconds: 120 });
    expect(job.status).toBe("done");
    expect(job.result).toEqual([{ mediaId: talk, speakers: [1, 2], turns: expect.any(Number) }]);
    const got = await call("getSpeakers", { mediaId: talk });
    expect(got.speakers.map((x: Json) => x.name)).toEqual(["Host", "Speaker 2"]);
    expect(got.turns[0]).toMatchObject({ speaker: 1, name: "Host" });
    expect(got.turns[got.turns.length - 1].speaker).toBe(2);
    expect((await call("renameSpeaker", { speaker: 1, name: "" })).name).toBe("Speaker 1");
  });

  it("syncs camera angles by sound and cuts between them", { timeout: 120_000 }, async () => {
    const [wide, close] = multicamAngles();
    await call("newProject", { name: "Multicam", canvas: { aspectRatio: "16:9", resolution: "720p" } });
    const imp = await call("importToMediaPanel", { paths: [wide, close] });
    const [medWide, medClose] = imp.addedIds as string[];
    const synced = await call("syncByAudio", { mediaIds: [medWide, medClose], waitSeconds: 60 });
    expect(synced.status).toBe("done");
    expect(synced.result.files[0].offsetSeconds).toBe(0);
    expect(Math.abs(synced.result.files[1].offsetSeconds - 3.2)).toBeLessThan(0.02);
    expect(synced.result.files[1].reliable).toBe(true);
    expect(synced.result.warnings).toEqual([]);

    // Two clips on the timeline become one multicam clip, synced by sound inside the job.
    const a = (await call("addMedia", { mediaId: medWide })).elementId;
    const b = (await call("addMedia", { mediaId: medClose })).elementId;
    const job = await call("createMulticam", { elementIds: [a, b], name: "Talk", waitSeconds: 60 });
    expect(job.status).toBe("done");
    const mc = job.result;
    expect(host.project.elements[a]).toBeUndefined();
    expect(host.project.elements[b]).toBeUndefined();
    const group = host.project.multicams![mc.groupId];
    expect(group.angles.map((x) => x.mediaId)).toEqual([medWide, medClose]);
    const video = host.project.elements[mc.videoElementId];
    // Overlap on the clock: 3.2 .. 10 (close runs 3.2 .. 13.2).
    expect(video.duration).toBeCloseTo(6.8, 1);
    await call("setPlayhead", { seconds: 2 });
    const cut = await call("switchAngle", { angle: 1 });
    expect(cut.elementIds).toHaveLength(1);
    const right = host.project.elements[cut.elementIds[0]] as Extract<typeof video, { type: "video" }>;
    expect(right.mediaId).toBe(medClose);
    // Wide shows clock 3.2 + 2 at timeline 2; close shows the same clock moment.
    expect(right.sourceInSourceSeconds + group.angles[1].offsetSeconds).toBeCloseTo(3.2 + 2, 3);
    expect(JSON.stringify(await callError("switchAngle", { angle: 7, timeSeconds: 1 }))).toMatch(/does not exist/);

    // Known offsets skip the sync and apply at once.
    const direct = await call("createMulticam", { angles: [{ mediaId: medWide, offsetSeconds: 0, label: "Wide" }, { mediaId: medClose, offsetSeconds: 3.2, label: "Close" }] });
    expect(host.project.multicams![direct.groupId].angles[1].label).toBe("Close");
    expect(JSON.stringify(await callError("createMulticam", { angles: [{ mediaId: medWide, offsetSeconds: 0 }, { mediaId: medClose }] }))).toMatch(/every angle or for none/);
  });

  it("groups clips into a compound clip and breaks it apart", async () => {
    const m = testMedia();
    await call("newProject", { name: "Compound", canvas: { aspectRatio: "9:16", resolution: "720p" } });
    const imp = await call("importToMediaPanel", { paths: [m.clipA, m.clipB] });
    const [medA, medB] = imp.addedIds as string[];
    const a = (await call("addMedia", { mediaId: medA })).elementId;
    const b = (await call("addMedia", { mediaId: medB })).elementId;
    const title = (await call("addText", { text: "Part one", start: 1, duration: 3 })).elementId;
    const probe = async () => {
      const f = await call("captureFrame", { time: 2, shortSide: 180, format: "png" });
      expect(f.warnings ?? []).toEqual([]);
      return [[0.3, 0.2], [0.5, 0.5], [0.7, 0.8]].map(([x, y]) => rgbAt(f.path, x, y));
    };
    const before = await probe();
    await call("setSelection", { elementIds: [a, title] });
    const made = await call("createCompoundClip", { name: "Part one" });
    expect(made.groupedIds).toEqual(expect.arrayContaining([a, title]));
    const info = await call("getCompoundClip", { elementId: made.elementId });
    expect(info.name).toBe("Part one");
    expect(info.tracks.map((t: Json) => t.kind)).toEqual(["main", "text"]);
    expect(info.shows).toEqual({ fromSeconds: 0, toSeconds: 6 });
    // Renders the same as the clips it holds.
    const after = await probe();
    after.forEach((px, i) => px.forEach((c, k) => expect(Math.abs(c - before[i][k]), `probe ${i}`).toBeLessThanOrEqual(3)));
    // Its own transform applies to the whole group: at half size the corner shows the background.
    await call("setTransform", { elementId: made.elementId, scale: 0.5 });
    const f = await call("captureFrame", { time: 2, shortSide: 180, format: "png" });
    expect(rgbAt(f.path, 0.05, 0.05).every((c) => c < 10)).toBe(true);
    await call("undo");
    const broken = await call("breakApartCompoundClip", { elementId: made.elementId });
    expect(broken.elementIds).toHaveLength(2);
    expect(host.project.sequences ?? {}).toEqual({});
    expect(host.project.tracks[0].elementIds.map((id) => host.project.elements[id].type)).toEqual(["video", "video"]);
    expect(host.project.tracks[0].elementIds[1]).toBe(b);
    expect(JSON.stringify(await callError("getCompoundClip", { elementId: b }))).toMatch(/not a compound clip/);
  });

  it("duplicates a project without linking it to the original", async () => {
    const { projectId } = await call("newProject", { name: "Original" });
    const { elementId } = await call("addText", { text: "Hello", start: 0, duration: 2 });
    const copy = (await call("duplicateProject", { projectId })).project;
    expect(copy).toMatchObject({ name: "Original (copy)", durationSeconds: 2 });
    expect(copy.id).not.toBe(projectId);
    expect(host.project.id).toBe(projectId);
    // Also works on a project that is not open, and takes a name.
    await call("openProject", { projectId: copy.id });
    expect(host.project.elements[elementId]).toMatchObject({ type: "text", text: "Hello" });
    expect((await call("duplicateProject", { projectId, name: "Short version" })).project.name).toBe("Short version");
    // Changing the copy leaves the original alone.
    await call("delete", { elementIds: [elementId] });
    await call("openProject", { projectId });
    expect(host.project.elements[elementId]).toBeDefined();
    expect((await callError("duplicateProject", { projectId: "prj_missing" })).error.code).toBe("PROJECT_NOT_FOUND");
  });

  it("removes, purges and relinks media and renames clips, one undo step each", async () => {
    const m = testMedia();
    await call("newProject", { name: "Media upkeep" });
    const [used, spare, extra] = (await call("importToMediaPanel", { paths: [m.clipA, m.clipB, m.object] })).addedIds as string[];
    const { elementId } = await call("addMedia", { mediaId: used });
    const mediaIds = () => Object.keys(host.project.media).sort();
    const all = [used, spare, extra].sort();

    expect((await callError("removeMedia", { mediaId: used })).error.message).toMatch(/still used/);
    expect((await callError("removeMedia", { mediaId: "med_missing" })).error.code).toBe("MEDIA_NOT_FOUND");
    expect((await call("removeMedia", { mediaId: spare })).removed).toBe(spare);
    expect(mediaIds()).toEqual([used, extra].sort());
    await call("undo");
    expect(mediaIds()).toEqual(all);

    const purged = await call("purgeUnusedMedia");
    expect(purged.count).toBe(2);
    expect([...purged.removed].sort()).toEqual([spare, extra].sort());
    expect(mediaIds()).toEqual([used]);
    await call("undo");
    expect(mediaIds()).toEqual(all);

    const { path: oldPath, name: oldName } = host.project.media[used];
    const moved = path.join(tempWorkspace("relink"), "moved.mp4");
    fs.mkdirSync(path.dirname(moved), { recursive: true });
    fs.copyFileSync(m.clipA, moved);
    expect((await call("relinkMedia", { mediaId: used, path: moved })).media).toMatchObject({ id: used, path: moved, name: "moved.mp4" });
    await call("undo");
    expect(host.project.media[used]).toMatchObject({ path: oldPath, name: oldName });
    expect((await callError("relinkMedia", { mediaId: "med_missing", path: moved })).error.code).toBe("MEDIA_NOT_FOUND");

    expect((await call("renameElement", { elementId, name: "  Opening shot " })).name).toBe("Opening shot");
    expect(host.project.elements[elementId].name).toBe("Opening shot");
    await call("renameElement", { elementId, name: "" });
    expect(host.project.elements[elementId].name).toBeUndefined();
    await call("undo");
    expect(host.project.elements[elementId].name).toBe("Opening shot");
  });

  it("edits clips inside a compound clip without breaking it apart", async () => {
    await call("newProject", { name: "Inside a compound" });
    const first = (await call("addText", { text: "One", start: 0, duration: 2 })).elementId;
    const second = (await call("addText", { text: "Two", start: 2, duration: 2 })).elementId;
    await call("setSelection", { elementIds: [first, second] });
    const { elementId } = await call("createCompoundClip", { name: "Titles" });
    const { sequenceId } = await call("getCompoundClip", { elementId });
    const inside = () => host.project.sequences![sequenceId];
    const original = structuredClone(inside());
    const edit = (args: Json) => call("editCompoundClip", { sequenceId, ...args });

    await edit({ op: "rename", name: "Intro" });
    expect(inside().name).toBe("Intro");
    expect(host.project.elements[elementId].name).toBe("Intro");
    await call("undo");
    expect(inside()).toEqual(original);

    await edit({ op: "trimEnd", elementId: first, time: 1.5 });
    expect(inside().elements[first].duration).toBeCloseTo(1.5);
    await call("undo");
    expect(inside()).toEqual(original);

    const { createdId } = await edit({ op: "split", elementId: first, time: 1 });
    expect(inside().elements[first].duration).toBeCloseTo(1);
    expect(inside().elements[createdId]).toMatchObject({ start: 1, duration: 1 });
    await call("undo");

    const cut = await edit({ op: "split", elementId: first, time: 1 });
    expect((await edit({ op: "roll", elementId: first, time: 1.3 })).delta).toBeCloseTo(0.3);
    expect(inside().elements[cut.createdId].start).toBeCloseTo(1.3);
    await call("undo");
    await call("undo");

    await edit({ op: "delete", elementId: second });
    expect(inside().elements[second]).toBeUndefined();
    expect(inside().elements[first]).toBeDefined();
    await call("undo");
    expect(inside()).toEqual(original);

    expect((await callError("editCompoundClip", { sequenceId, op: "move", elementId: first })).error.code).toBe("INVALID_ARGUMENT");
    await callError("editCompoundClip", { sequenceId: "seq_missing", op: "rename", name: "X" });
  });

  it("covers every registered tool", () => {
    const missing = allTools().map((t) => t.name).filter((n) => !called.has(n) && (fullStack || !NEEDS_FULL_STACK.includes(n)) && (haveVision || !NEEDS_VISION.includes(n)));
    expect(missing).toEqual([]);
  });
});

/** Two "cameras" filming one event: their sound is the same random bursts, the second started 3.2 s later. */
function multicamAngles(): [string, string] {
  const out = [path.join(MEDIA_DIR, "mc_wide.mp4"), path.join(MEDIA_DIR, "mc_close.mp4")] as [string, string];
  if (out.every((f) => fs.existsSync(f))) return out;
  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  const SR = 48000;
  const pcm = new Float32Array(SR * 14);
  let seed = 7;
  const rng = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  for (let t = 0.2; t < 13.8; t += 0.15 + rng() * 0.6) {
    const at = Math.floor(t * SR);
    const len = Math.floor((0.03 + rng() * 0.1) * SR);
    const f = 200 + rng() * 1800;
    for (let i = 0; i < len && at + i < pcm.length; i++) pcm[at + i] += 0.6 * Math.exp(-i / (len / 3)) * Math.sin((2 * Math.PI * f * i) / SR);
  }
  for (let i = 0; i < pcm.length; i++) pcm[i] += (rng() - 0.5) * 0.01;
  const raw = path.join(MEDIA_DIR, `${process.pid}-event.f32`);
  fs.writeFileSync(raw, Buffer.from(pcm.buffer));
  const make = (file: string, from: number, length: number, video: string) => {
    const tmp = path.join(MEDIA_DIR, `${process.pid}-${path.basename(file)}`);
    execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "lavfi", "-i", `${video}=size=640x360:rate=30`, "-f", "f32le", "-ar", String(SR), "-ac", "1", "-i", raw,
      "-filter_complex", `[1:a]atrim=${from}:${from + length},asetpts=N/SR/TB[a]`, "-map", "0:v", "-map", "[a]", "-t", String(length),
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", tmp]);
    fs.renameSync(tmp, file);
  };
  make(out[0], 0, 10, "testsrc2");
  make(out[1], 3.2, 10, "smptebars");
  fs.rmSync(raw);
  return out;
}
