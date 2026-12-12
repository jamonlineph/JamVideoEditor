// Smoke test for the Tauri shell (R0.2 in docs/RUST-PLAN.md), the same on every platform:
//
//   node apps/tauri/smoke.mjs [--port N] [--timeout S] [--out report.json] [--after "shell command"]
//                             [--mode preview [--backend gl]] [-- command that starts the app …]
//
// 1. Starts today's engine in browser mode for a fresh workspace, allowing Tauri's origins.
// 2. Runs the command (with JAMCUT_ENGINE_URL, JAMCUT_ENGINE_TOKEN and JAMCUT_SMOKE=1 set for a
//    desktop app). For a phone it only launches the installed app; that build has the address
//    staged already (stage.mjs, with the same token from JAMCUT_ENGINE_TOKEN).
// 3. Waits for the page's report (web/boot.js), which it writes into the workspace through the
//    engine, prints it, runs --after while the engine is still up (a screenshot, say), and exits 0
//    only if every check passed.
//
// --mode preview runs R0.3's native preview page instead of the editor (web/preview.js): the page
// reads the mode from tauri-smoke-mode.json in the workspace, so phones need no rebuild for it. That
// page stays open for --after to take a screenshot (ci/check-preview.mjs checks it). --backend
// limits its GPU backends ("gl", "vulkan", a comma list as in WGPU_BACKEND), phones included.
//
// Needs `npm run build` at the repository root first (the engine and the browser UI).
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const argv = process.argv.slice(2);
const split = argv.indexOf("--");
const command = split >= 0 ? argv.slice(split + 1) : [];
const opts = split >= 0 ? argv.slice(0, split) : argv;
const option = (name, fallback) => {
  const i = opts.indexOf(name);
  return i >= 0 ? opts[i + 1] : fallback;
};
const port = Number(option("--port", "47615"));
const timeout = Number(option("--timeout", "240")) * 1000;
const out = option("--out");
const after = option("--after");
const mode = option("--mode");
const backend = option("--backend");
const origins = "tauri://localhost,http://tauri.localhost,https://tauri.localhost";

const token = process.env.JAMCUT_ENGINE_TOKEN || randomBytes(24).toString("hex");
if (!/^[0-9a-f]{32,}$/.test(token)) throw new Error("JAMCUT_ENGINE_TOKEN must be 32 or more hex digits (the engine's browser-mode token)");
const workspace = process.env.JAMCUT_SMOKE_WORKSPACE || fs.mkdtempSync(path.join(os.tmpdir(), "jamcut-tauri-"));
fs.mkdirSync(workspace, { recursive: true });
// Browser mode keeps its token here; a phone build was staged with this same one.
fs.writeFileSync(path.join(workspace, ".web-token"), token + "\n", { mode: 0o600 });
const report = path.join(workspace, "tauri-smoke.json");
fs.rmSync(report, { force: true });
const modeFile = path.join(workspace, "tauri-smoke-mode.json");
if (mode) fs.writeFileSync(modeFile, JSON.stringify({ mode, backend }) + "\n");
else fs.rmSync(modeFile, { force: true });

const log = (s) => console.log(`[smoke] ${s}`);
const children = [];
const stop = () => {
  for (const c of children) if (c.exitCode === null && c.signalCode === null) c.kill();
};
const finish = (code, why) => {
  log(why);
  stop();
  process.exit(code);
};
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => finish(130, `stopped (${signal})`));

const engine = spawn(process.execPath, [path.join(root, "packages/mcp/dist/cli.js"), "serve", "--web", "--port", String(port), "--allow-origin", origins], {
  env: { ...process.env, JAMCUT_WORKSPACE: workspace },
  stdio: ["ignore", "ignore", "inherit"],
});
children.push(engine);
engine.on("exit", (code) => finish(1, `the engine stopped (${code})`));

const base = `http://127.0.0.1:${port}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
for (let i = 0; ; i++) {
  try {
    if ((await fetch(`${base}/health`)).ok) break;
  } catch {
    /* starting */
  }
  if (i > 300) finish(1, "the engine did not start");
  await sleep(100);
}
// A busy port makes the engine pick another one, which the app would not know.
const cfg = await fetch(`${base}/web/config?token=${token}`, { headers: { origin: "tauri://localhost" } });
if (!cfg.ok) finish(1, `the engine on port ${port} is not ours (${cfg.status})`);
log(`engine ready at ${base} (workspace ${workspace})`);

if (command.length) {
  // A path to the app ("apps/tauri/…/jamcut-studio.exe") in this platform's own form; a command (adb, xcrun) as is.
  const program = /[\\/]/.test(command[0]) ? path.resolve(command[0]) : command[0];
  log(`starting: ${[program, ...command.slice(1)].join(" ")}`);
  const app = spawn(program, command.slice(1), {
    env: { ...process.env, JAMCUT_ENGINE_URL: base, JAMCUT_ENGINE_TOKEN: token, JAMCUT_SMOKE: "1" },
    stdio: "inherit",
  });
  app.on("error", (e) => finish(1, `could not start ${program}: ${e.message}`));
  children.push(app);
  // A launcher (adb, simctl) returns at once; a desktop app exits after writing its report.
  app.on("exit", (code) => {
    if (code && !fs.existsSync(report)) finish(1, `the app stopped (${code}) without a report`);
  });
} else log(`waiting for the app (engine ${base}, token in ${path.join(workspace, ".web-token")})`);

const deadline = Date.now() + timeout;
while (!fs.existsSync(report)) {
  if (Date.now() > deadline) finish(1, `no report after ${timeout / 1000} s`);
  await sleep(250);
}
await sleep(250); // the write may still be finishing
const text = fs.readFileSync(report, "utf8");
console.log(text);
if (out) fs.writeFileSync(out, text);
// A wedged device must not hang the run: the command gets two minutes.
if (after) {
  const r = spawnSync(after, { shell: true, stdio: "inherit", timeout: 120_000 });
  if (r.error || r.status !== 0) log(`--after did not finish cleanly: ${r.error?.message ?? `exit ${r.status ?? r.signal}`}`);
}
let result;
try {
  result = JSON.parse(text);
} catch {
  finish(1, "the report is not JSON");
}
finish(result.ok ? 0 : 1, result.ok ? "passed" : `failed: ${Object.entries(result.checks).filter(([, v]) => !v).map(([k]) => k).join(", ")}`);
