import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addMediaToTimeline, normalizeWord, timelineWords } from "@jamcut/core";
import { EngineHost, autoEditFiles, listAutopilotJobs, AutopilotWatcher } from "../src/index.js";
import { canSpeak, speechClip, tempWorkspace, testMedia, transcriptionReady } from "./media.js";

const canTranscribe = await transcriptionReady();

// These need real speech and a transcript (whisper.cpp, or Whisper base as ONNX).
describe.runIf(canTranscribe && canSpeak)("retake detection in edits", () => {
  let host: EngineHost;
  beforeAll(async () => {
    host = EngineHost.create({ workspaceRoot: tempWorkspace("retakes"), validate: true });
    host.newProject({ name: "Retakes" });
    const imp = await host.importMedia([speechClip()]);
    host.mutate("add", "t", (c) => addMediaToTimeline(c, c.draft.media[imp.assets[0].id], {}));
    const job = host.transcripts.start(host.transcripts.missingForTimeline());
    expect((await host.jobs.wait(job.id, 110_000)).status).toBe("done");
  }, 120_000);
  afterAll(() => host.dispose());

  it("removes the repeated take on the device", async () => {
    const r = await host.transcripts.edit([{ op: "remove_retakes" }], "t");
    expect((r.result as { method: string }[])[0].method).toBe("heuristic");
    const text = timelineWords(host.project, host.transcripts.all()).words.map((x) => normalizeWord(x.text)).join(" ");
    expect(text).toContain("second cut every single silence");
    expect(text.match(/\bsecond\b/g)).toHaveLength(1);
  });
});

describe.runIf(canTranscribe && canSpeak)("autopilot", () => {
  it("turns a dropped video into an edited, rendered project without touching the open project", { timeout: 240_000 }, async () => {
    const root = tempWorkspace("autopilot");
    const main = EngineHost.create({ workspaceRoot: root });
    const open = main.newProject({ name: "What I am working on" });
    const watcher = new AutopilotWatcher({ workspaceRoot: root, render: "preview", engine: { validate: true } });
    fs.mkdirSync(watcher.paths.autoEdit, { recursive: true });
    fs.copyFileSync(speechClip(), path.join(watcher.paths.autoEdit, "my tip.mp4"));
    fs.copyFileSync(testMedia().photo, path.join(watcher.paths.autoEdit, "ignored.png"));
    expect(watcher.pending()).toEqual(["my tip.mp4"]);
    expect(await watcher.tick()).toEqual([]); // first sight: wait for the size to settle
    const [job] = await watcher.tick();
    expect(job.status, job.error).toBe("done");
    expect(job.projectName).toBe("my tip");
    expect(job.removedSeconds).toBeGreaterThan(3);
    expect(fs.existsSync(job.output!)).toBe(true);
    expect(fs.existsSync(path.join(watcher.paths.autoEdit, "done", "my tip.mp4"))).toBe(true);
    expect(watcher.pending()).toEqual([]);
    expect(listAutopilotJobs(watcher.paths)[0]).toMatchObject({ id: job.id, status: "done" });
    // The creator's open project and the project restored on next start are unchanged.
    expect(main.appState.openProjectId).toBe(open.id);
    expect(JSON.parse(fs.readFileSync(main.paths.sessionFile, "utf8")).openProjectId).toBe(open.id);
    expect(main.listProjects().map((p) => p.name).sort()).toEqual(["What I am working on", "my tip"]);
    main.dispose();
    const failed = await autoEditFiles(["/nope/missing.mp4"], { workspaceRoot: root, render: "none" });
    expect(failed.status).toBe("failed");
    expect(failed.error).toMatch(/not found/i);
  });
});
