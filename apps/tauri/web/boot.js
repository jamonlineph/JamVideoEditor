// Starts the bundled editor in the Tauri shell (R0.2 in docs/RUST-PLAN.md): find the engine, load its
// settings, then the app. The page is the browser build of today's UI (apps/desktop/src/web), so
// everything else talks to the engine the way browser mode does, at the address set here.
(async () => {
  const status = document.getElementById("boot");
  const say = (text) => status && (status.textContent = text);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // Desktop: the shell injects the address from its environment. Phones get no environment, so the
  // build stages it in engine.json (apps/tauri/stage.mjs).
  let engine = window.__jamcutEngine;
  if (!engine) {
    try {
      engine = await (await fetch("engine.json")).json();
    } catch {
      engine = { url: "http://127.0.0.1:4417", token: "" };
    }
    window.__jamcutEngine = engine;
  }
  const url = (path) => `${engine.url.replace(/\/+$/, "")}${path}${path.includes("?") ? "&" : "?"}token=${encodeURIComponent(engine.token)}`;

  // The engine may still be starting: keep asking.
  for (;;) {
    try {
      const r = await fetch(url("/web/config"));
      if (r.ok) {
        window.__jamcut = await r.json();
        break;
      }
      say(`The engine at ${engine.url} refused this app (${r.status}). Start it with: jamcut serve --web --allow-origin ${location.origin}`);
    } catch {
      say(`Waiting for the engine at ${engine.url}…`);
    }
    await sleep(1000);
  }
  // The smoke run may ask for another page (R0.3's native preview) through a file in the workspace.
  if (engine.smoke) {
    const file = `${window.__jamcut.workspace}/tauri-smoke-mode.json`;
    const mode = await fetch(url(`/web/file?path=${encodeURIComponent(file)}`))
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null);
    if (mode?.mode === "preview") return location.replace(`preview.html${mode.backend ? `?backend=${encodeURIComponent(mode.backend)}` : ""}`);
  }
  status?.remove();
  const app = document.createElement("script");
  app.src = "app.js";
  if (engine.smoke) app.addEventListener("load", () => smoke(url).catch((e) => console.error(e)));
  document.body.appendChild(app);
})();

/**
 * Smoke test (CI): the editor must connect, show Home, call a tool, open the editor for a new
 * project, and reach the shell over IPC. The report goes to the engine's workspace through the same
 * endpoint the UI writes files with, so the check works the same on desktop and phones.
 */
async function smoke(url) {
  const started = performance.now();
  const report = { ok: false, origin: location.origin, userAgent: navigator.userAgent, checks: {}, features: {}, shell: null, errors: [] };
  window.addEventListener("error", (e) => report.errors.push(String(e.message)));
  window.addEventListener("unhandledrejection", (e) => report.errors.push(String(e.reason?.message ?? e.reason)));
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, ms = 30000) => {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) {
      try {
        if (test()) return true;
      } catch {
        /* not yet */
      }
    }
    return false;
  };
  const step = async (name, fn) => {
    try {
      report.checks[name] = !!(await fn());
    } catch (e) {
      report.checks[name] = false;
      report.errors.push(`${name}: ${e?.message ?? e}`);
    }
  };

  await step("connected", () => until(() => window.jamcut.live.state.connected));
  await step("home", () => until(() => document.querySelector(".home")));
  await step("toolCall", async () => {
    const settings = await window.jamcut.live.call("getSettings");
    report.features.engine = settings.features;
    return true;
  });
  // The fs stand-in makes synchronous requests (with a CORS preflight from here).
  await step("syncRequest", () => {
    const x = new XMLHttpRequest();
    x.open("POST", url("/web/fs"), false);
    x.setRequestHeader("content-type", "application/json");
    x.send(JSON.stringify({ op: "exists", path: window.__jamcut.workspace }));
    return x.status === 200 && JSON.parse(x.responseText).result === true;
  });
  await step("ipc", async () => {
    report.shell = await window.__TAURI__.core.invoke("shell_info");
    return true;
  });
  await step("editor", async () => {
    await window.jamcut.live.call("newProject", { name: "Tauri smoke" });
    return until(() => document.querySelector(".editor .timeline") && document.querySelector(".stage canvas.preview"));
  });

  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2");
  Object.assign(report.features, {
    webgl2: !!gl,
    webglRenderer: gl ? gl.getParameter(gl.RENDERER) : null,
    offscreenCanvas: typeof OffscreenCanvas !== "undefined",
    webCodecs: typeof VideoDecoder !== "undefined",
    // Exposed is not enough (Android's WebView 113 has navigator.gpu): ask for an adapter.
    webGpu: !!(await navigator.gpu?.requestAdapter().catch(() => null)),
    sharedArrayBuffer: typeof SharedArrayBuffer !== "undefined",
    audioWorklet: typeof AudioWorkletNode !== "undefined",
    mediaRecorder: typeof MediaRecorder !== "undefined",
    getUserMedia: !!navigator.mediaDevices?.getUserMedia,
    fileSystemAccess: typeof window.showOpenFilePicker === "function",
  });
  // The bundled faces the compositor draws text with, loaded from the app's own files.
  await step("fonts", async () => (report.features.fonts = (await document.fonts.load('16px "Inter"')).length > 0));
  report.ms = Math.round(performance.now() - started);
  report.ok = Object.values(report.checks).every(Boolean);

  const file = `${window.__jamcut.workspace}/tauri-smoke.json`;
  const put = await fetch(url(`/web/write?path=${encodeURIComponent(file)}`), { method: "PUT", body: JSON.stringify(report, null, 2) });
  if (!put.ok) console.error(`Could not write the smoke report (${put.status})`);
  // Desktop shells exit with the result; on phones the CI stops the app.
  await window.__TAURI__?.core.invoke("smoke_done", { ok: report.ok }).catch(() => {});
}
