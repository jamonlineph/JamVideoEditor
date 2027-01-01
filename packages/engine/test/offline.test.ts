import fs from "node:fs";
import path from "node:path";
import { transform } from "esbuild";
import { describe, expect, it } from "vitest";
// @ts-expect-error a build script without types
import { bundleEngine } from "../../../scripts/bundle-engine.mjs";
import { loadSettings, resolveWorkspace } from "../src/index.js";
import { MODELS } from "../src/modelList.js";
import { tempWorkspace } from "./media.js";

const root = path.resolve(import.meta.dirname, "../../..");

/** Addresses that appear in the apps but are never contacted. Add one only with its reason. */
const ALLOWED = [
  // Names of XML and JSON formats, which happen to look like links.
  /^http:\/\/www\.w3\.org\//,
  /^https?:\/\/json-schema\.org\//,
  /^https:\/\/raw\.githubusercontent\.com\/ajv-validator\//,
  /^https:\/\/spec\.openapis\.org\//,
  // Help links inside libraries' error messages.
  /^https:\/\/react\.dev\/errors\//,
  /^https:\/\/bit\.ly\/3cXEKWf$/,
  /^https:\/\/web\.dev\/cross-origin-isolation-guide\/$/,
  /^https:\/\/github\.com\/modelcontextprotocol\/modelcontextprotocol\/issues\/986$/,
  // The local server reading the address of a request it received (our http.ts and the MCP library).
  /^http:\/\/\$\{(hostHeader\}|req\.headers\.host)/,
  // Checks whether text is an IPv6 address (zod).
  /^http:\/\/\[\$\{/,
];
// Shown when a model file is missing, so a person can fetch it.
const MODEL_LINKS = new Set(Object.values(MODELS).map((m) => m.url));
const LOOPBACK = /^(https?|wss?):\/\/(127\.0\.0\.1|localhost)(?=[:/]|$)/;

/** Addresses in the code itself: comments (documentation links in libraries) are dropped first. */
async function addresses(file: string): Promise<string[]> {
  const source = fs.readFileSync(file, "utf8");
  const code = /\.(js|mjs|cjs)$/.test(file) ? (await transform(source, { minifyWhitespace: true, legalComments: "none" })).code : source;
  return [...new Set(code.match(/\b(?:https?|wss?):\/\/[^\s"'`<>)\\;]+/g) ?? [])];
}
const unexpected = (urls: string[]) => urls.filter((u) => !LOOPBACK.test(u) && !MODEL_LINKS.has(u) && !ALLOWED.some((a) => a.test(u)));

describe("the apps contact no server", () => {
  it("has no outside address in the built engine", async () => {
    const out = path.join(tempWorkspace("offline"), "cli.mjs");
    await bundleEngine(out);
    const found = await addresses(out);
    expect(found.some((u) => LOOPBACK.test(u))).toBe(true);
    expect(unexpected(found)).toEqual([]);
  }, 60_000);

  it("has no outside address in the built interface", async () => {
    for (const f of ["app.js", "main.cjs", "index.html", "styles.css", "web/app.js", "web/index.html", "web/render-host.js", "web/render-host.html"]) {
      expect(unexpected(await addresses(path.join(root, "apps/desktop/dist", f))), f).toEqual([]);
    }
  });

  it("would notice a server", () => {
    expect(unexpected(["https://api.example.com", "http://127.0.0.1.example.com/", "http://127.0.0.1:4417/mcp"])).toEqual(["https://api.example.com", "http://127.0.0.1.example.com/"]);
  });

  it("has no API key setting, and drops one saved by an earlier version", () => {
    const paths = resolveWorkspace(tempWorkspace("old-settings"));
    fs.mkdirSync(path.dirname(paths.settingsFile), { recursive: true });
    fs.writeFileSync(paths.settingsFile, JSON.stringify({ language: "es", claude: { model: "x", apiKeyEnv: "ANTHROPIC_API_KEY", enabled: true } }));
    const settings = loadSettings(paths);
    expect(settings.language).toBe("es");
    expect(settings).not.toHaveProperty("claude");
  });
});
