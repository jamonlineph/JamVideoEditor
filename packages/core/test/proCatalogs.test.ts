import { describe, expect, it } from "vitest";
import {
  AUDIO_EFFECTS_CATALOG,
  EFFECTS_CATALOG,
  EditContext,
  RENDER_SUPPORT,
  SFX_CATALOG,
  TRANSITIONS_CATALOG,
  addMediaAssets,
  addMediaToTimeline,
  applyAudioEffect,
  buildAudioPlan,
  createProject,
  finalize,
  sequentialIds,
  setPitch,
  sfxForTransition,
  snapshotMain,
} from "../src/index.js";

describe("pro catalogs and audio FX ops", () => {
  it("lists every effect and transition in RENDER_SUPPORT", () => {
    const nonSubject = EFFECTS_CATALOG.filter((e) => !e.data.requiresSubjectMask).map((e) => e.id);
    for (const id of nonSubject) expect(RENDER_SUPPORT.effects).toContain(id);
    const transitions = TRANSITIONS_CATALOG.filter((t) => t.id !== "none").map((t) => t.id);
    for (const id of transitions) expect(RENDER_SUPPORT.transitions).toContain(id);
    expect(EFFECTS_CATALOG.length).toBeGreaterThanOrEqual(50);
    expect(TRANSITIONS_CATALOG.length).toBeGreaterThanOrEqual(40);
  });

  it("ships procedural SFX and audio FX catalogs with valid transition mapping", () => {
    expect(SFX_CATALOG.length).toBeGreaterThanOrEqual(40);
    expect(AUDIO_EFFECTS_CATALOG.length).toBeGreaterThanOrEqual(16);
    const sfxIds = new Set(SFX_CATALOG.map((s) => s.id));
    for (const tr of TRANSITIONS_CATALOG) {
      expect(sfxIds.has(sfxForTransition(tr.id))).toBe(true);
    }
  });

  it("supports pitch shift and audio effects stack in AudioClipPlan", () => {
    const ids = sequentialIds();
    const project = createProject({ id: ids("prj"), name: "Audio FX Test", ids, now: 1 });
    const run = (fn: (ctx: EditContext) => unknown) => {
      const ctx = new EditContext(project, ids, 1);
      const before = snapshotMain(project);
      const res = fn(ctx);
      finalize(ctx, before);
      return res;
    };
    const audio = {
      id: ids("med"),
      kind: "audio" as const,
      name: "voice.wav",
      path: "/tmp/voice.wav",
      durationSourceSeconds: 5,
      hasVideo: false,
      hasAudio: true,
      audioChannels: 2,
      sampleRate: 48000,
      sizeBytes: 1024,
      importedAt: 1,
    };
    let elId = "";
    run((ctx) => {
      addMediaAssets(ctx, [audio]);
      elId = addMediaToTimeline(ctx, audio, { start: 0, role: "voiceover" }).id;
      setPitch(ctx, project.elements[elId], -4);
    });
    const inst = run((ctx) => applyAudioEffect(ctx, project.elements[elId], "voice_robot", { intensity: 80 })) as { instanceId: string };
    const plan = buildAudioPlan(project);
    expect(plan).toHaveLength(1);
    expect(plan[0].pitchSemitones).toBe(-4);
    expect(plan[0].audioEffects).toHaveLength(1);
    expect(plan[0].audioEffects?.[0].effectId).toBe("voice_robot");
    expect(plan[0].audioEffects?.[0].intensity).toBe(80);

    run((ctx) => applyAudioEffect(ctx, project.elements[elId], "voice_robot", { instanceId: inst.instanceId, intensity: 40 }));
    expect(buildAudioPlan(project)[0].audioEffects?.[0].intensity).toBe(40);

    run((ctx) => applyAudioEffect(ctx, project.elements[elId], "voice_robot", { instanceId: inst.instanceId, remove: true }));
    expect(buildAudioPlan(project)[0].audioEffects).toBeUndefined();

    run((ctx) => setPitch(ctx, project.elements[elId], 0));
    expect(buildAudioPlan(project)[0].pitchSemitones).toBeUndefined();
  });
});
