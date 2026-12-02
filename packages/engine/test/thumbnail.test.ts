import fs from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { addMediaToTimeline } from "@jamcut/core";
import { EngineHost, thumbnailSource } from "../src/index.js";
import { tempWorkspace, testMedia } from "./media.js";

const hosts: EngineHost[] = [];
afterEach(() => {
  while (hosts.length) hosts.pop()!.dispose();
});

async function until<T>(fn: () => T | undefined | null, ms = 15_000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v) return v;
    if (Date.now() > end) throw new Error("timed out");
    await new Promise((r) => setTimeout(r, 100));
  }
}

describe("project thumbnails on Home", () => {
  it("are made from the first main-track clip once a project is closed", async () => {
    const h = EngineHost.create({ workspaceRoot: tempWorkspace("thumb"), validate: true });
    hosts.push(h);
    const project = h.newProject({ name: "Thumbs" });
    expect(h.listProjects({}).find((p) => p.id === project.id)?.thumbnailPath).toBeNull();
    const imp = await h.importMedia([testMedia().clipA]);
    h.mutate("add", "t", (c) => addMediaToTimeline(c, c.draft.media[imp.assets[0].id], {}));
    expect(thumbnailSource(h.project)?.kind).toBe("video");
    h.closeProject();
    const file = await until(() => h.listProjects({}).find((p) => p.id === project.id)?.thumbnailPath);
    expect(path.basename(file)).toMatch(/^thumbnail-[0-9a-f]+\.jpg$/);
    expect(fs.statSync(file).size).toBeGreaterThan(500);
  });

  it("has no source for an empty project", () => {
    const h = EngineHost.create({ workspaceRoot: tempWorkspace("thumb-empty"), validate: true });
    hosts.push(h);
    h.newProject({ name: "Empty" });
    expect(thumbnailSource(h.project)).toBeNull();
  });
});
