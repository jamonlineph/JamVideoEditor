import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyLegacyEnv, defaultWorkspaceRoot } from "../src/index.js";

describe("settings from before the rename to JamCut Studio", () => {
  it("reads OPENEDITS_* as JAMCUT_* without overriding new names", () => {
    const env: NodeJS.ProcessEnv = { OPENEDITS_PORT: "5000", OPENEDITS_FFMPEG: "/old/ffmpeg", JAMCUT_FFMPEG: "/new/ffmpeg" };
    applyLegacyEnv(env);
    expect(env.JAMCUT_PORT).toBe("5000");
    expect(env.JAMCUT_FFMPEG).toBe("/new/ffmpeg");
  });

  describe("default workspace", () => {
    const saved = process.env.JAMCUT_WORKSPACE;
    let home = "";
    afterEach(() => {
      vi.restoreAllMocks();
      if (saved === undefined) delete process.env.JAMCUT_WORKSPACE;
      else process.env.JAMCUT_WORKSPACE = saved;
      fs.rmSync(home, { recursive: true, force: true });
    });
    const withHome = () => {
      home = fs.mkdtempSync(path.join(os.tmpdir(), "jamcut-home-"));
      vi.spyOn(os, "homedir").mockReturnValue(home);
      delete process.env.JAMCUT_WORKSPACE;
    };

    it("keeps using an existing OpenEdits workspace", () => {
      withHome();
      const legacy = path.join(home, "Videos", "OpenEdits");
      fs.mkdirSync(legacy, { recursive: true });
      expect(defaultWorkspaceRoot()).toBe(legacy);
    });

    it("prefers a JamCut workspace once there is one", () => {
      withHome();
      fs.mkdirSync(path.join(home, "Videos", "OpenEdits"), { recursive: true });
      const fresh = path.join(home, "Movies", "JamCut");
      fs.mkdirSync(fresh, { recursive: true });
      expect(defaultWorkspaceRoot()).toBe(fresh);
    });

    it("starts a JamCut workspace on a new computer", () => {
      withHome();
      expect(path.basename(defaultWorkspaceRoot())).toBe("JamCut");
    });
  });
});
