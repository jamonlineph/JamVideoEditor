// Stages the Tauri app's frontend (apps/tauri/dist): the browser build of today's UI
// (apps/desktop/dist/web, from `npm run build`) with this shell's own index.html and boot script.
//
// Phones get no environment at run time, so for them the engine's address is staged here, from
// JAMCUT_ENGINE_URL, JAMCUT_ENGINE_TOKEN and JAMCUT_SMOKE (engine.json). Desktop builds read the
// same variables when the app starts instead.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const web = path.join(here, "..", "desktop", "dist", "web");
const out = path.join(here, "dist");

if (!fs.existsSync(path.join(web, "app.js"))) {
  console.error(`The browser build is missing (${web}). Run npm run build at the repository root first.`);
  process.exit(1);
}
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
// Not the browser page itself, its install manifest or the Android compositor page.
for (const f of ["app.js", "styles.css", "icon-192.png", "fonts"]) {
  fs.cpSync(path.join(web, f), path.join(out, f), { recursive: true });
}
for (const f of ["index.html", "boot.js", "preview.html", "preview.css", "preview.js"]) fs.copyFileSync(path.join(here, "web", f), path.join(out, f));

const { JAMCUT_ENGINE_URL: url, JAMCUT_ENGINE_TOKEN: token, JAMCUT_SMOKE: smoke } = process.env;
if (url) {
  fs.writeFileSync(path.join(out, "engine.json"), JSON.stringify({ url, token: token ?? "", smoke: smoke === "1" }) + "\n");
  console.log(`staged the UI with the engine at ${url}${smoke === "1" ? " (smoke test)" : ""}`);
} else console.log("staged the UI");
