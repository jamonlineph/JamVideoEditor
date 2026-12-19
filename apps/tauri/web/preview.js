// Spike R0.3 (docs/RUST-PLAN.md, D3): drives the native preview under this page. Lays out a 16:9
// stage, tells Rust where it is (preview_area) and shows what the render thread reports. In the CI
// smoke run it also waits for steady frames and writes a report through the engine, like boot.js.
(async () => {
  const $ = (s) => document.querySelector(s);
  const invoke = (cmd, args) => window.__TAURI__.core.invoke(cmd, args);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const wrap = $(".stage-wrap");
  const stage = $("#stage");
  const errors = [];
  window.addEventListener("error", (e) => errors.push(String(e.message)));
  window.addEventListener("unhandledrejection", (e) => errors.push(String(e.reason?.message ?? e.reason)));

  let engine = window.__jamcutEngine;
  if (!engine) engine = await fetch("engine.json").then((r) => r.json()).catch(() => null);
  const smoke = !!engine?.smoke;

  // The largest 16:9 stage that fits, with room for the outline.
  const layout = () => {
    const r = wrap.getBoundingClientRect();
    const pad = 16;
    let w = Math.max(0, r.width - 2 * pad);
    let h = Math.max(0, r.height - 2 * pad);
    if (w / h > 16 / 9) w = (h * 16) / 9;
    else h = (w * 9) / 16;
    w = Math.floor(w);
    h = Math.floor(h);
    Object.assign(stage.style, { width: `${w}px`, height: `${h}px`, left: `${Math.round((r.width - w) / 2)}px`, top: `${Math.round((r.height - h) / 2)}px` });
  };
  const area = () => {
    const r = stage.getBoundingClientRect();
    return { x: r.x, y: r.y, width: r.width, height: r.height };
  };
  const sendArea = () => invoke("preview_area", { area: area(), scale: devicePixelRatio }).catch((e) => errors.push(`preview_area: ${e}`));

  // A test run can limit the GPU backends (smoke.mjs --backend, through boot.js).
  const backends = new URLSearchParams(location.search).get("backend");
  await invoke("preview_start", { maximize: smoke, backends }).catch((e) => errors.push(`preview_start: ${e}`));
  layout();
  await sendArea();
  new ResizeObserver(() => {
    layout();
    sendArea();
  }).observe(wrap);
  window.addEventListener("resize", () => {
    layout();
    sendArea();
  });

  let playing = true;
  $("#play").addEventListener("click", async () => {
    playing = !playing;
    $("#play").textContent = playing ? "Pause" : "Play";
    await invoke("preview_play", { playing });
  });

  let status = null;
  const fmt = (n) => (typeof n === "number" ? n.toFixed(1) : "–");
  const show = () => {
    if (!status) return;
    const f = status.frames;
    $("#state").textContent = status.error ? `Error: ${status.error}` : status.ready ? `${fmt(f.fps)} fps` : "Starting the GPU…";
    $("#info").textContent = [
      `method   ${status.method}`,
      `gpu      ${status.gpu ? `${status.gpu.name} (${status.gpu.backend}, ${status.gpu.deviceType})` : "–"}`,
      `driver   ${status.gpu?.driver || "–"}`,
      `surface  ${status.surface ?? "–"} ${status.size.join("×")}`,
      `clip     ${status.clip[0]}×${status.clip[1]} at ${status.clip[2]} fps (YUV 4:2:0)`,
    ].join("\n");
    $("#stats").textContent = [
      `frames ${f.frames}  uploads ${f.uploads}  ${fmt(f.fps)} fps`,
      `interval ${fmt(f.intervalMs)} ms (p95 ${fmt(f.intervalP95Ms)}, max ${fmt(f.intervalMaxMs)})`,
      `CPU per frame ${fmt(f.costMs)} ms (p95 ${fmt(f.costP95Ms)})`,
      `upload ${fmt(status.phases.upload)}  acquire ${fmt(status.phases.acquire)}  draw ${fmt(status.phases.draw)}  present ${fmt(status.phases.present)} ms`,
      `origin ${status.origin.map((v) => Math.round(v)).join(", ")}  area ${status.area ? status.area.map((v) => Math.round(v)).join(", ") : "–"}  css ${Object.values(area()).map((v) => Math.round(v)).join(", ")} × ${devicePixelRatio}`,
    ].join("\n");
  };
  const poll = async () => {
    status = await invoke("preview_status").catch((e) => (errors.push(`preview_status: ${e}`), null));
    show();
    return status;
  };
  setInterval(poll, 500);

  if (!smoke) return;
  // CI: wait for steady frames, measure for three seconds, report.
  const started = performance.now();
  while (performance.now() - started < 90000) {
    const s = await poll();
    if (s?.error || (s?.ready && s.frames.frames >= 120 && s.frames.uploads >= 40)) break;
    await sleep(250);
  }
  layout();
  await sendArea();
  await sleep(3000);
  const s = await poll();
  const report = {
    kind: "preview",
    ok: false,
    origin: location.origin,
    userAgent: navigator.userAgent,
    checks: {
      started: !!s?.ready && !s.error,
      frames: (s?.frames.frames ?? 0) >= 120,
      uploads: (s?.frames.uploads ?? 0) >= 40,
      area: !!s?.area,
    },
    status: s,
    // Where the stage is, for the screenshot check.
    stage: { css: area(), devicePixelRatio, viewport: { width: innerWidth, height: innerHeight } },
    shell: await invoke("shell_info").catch(() => null),
    ms: Math.round(performance.now() - started),
    errors,
  };
  report.ok = Object.values(report.checks).every(Boolean);
  const url = (path) => `${engine.url.replace(/\/+$/, "")}${path}${path.includes("?") ? "&" : "?"}token=${encodeURIComponent(engine.token)}`;
  const config = await fetch(url("/web/config")).then((r) => r.json());
  const put = await fetch(url(`/web/write?path=${encodeURIComponent(`${config.workspace}/tauri-smoke.json`)}`), { method: "PUT", body: JSON.stringify(report, null, 2) });
  if (!put.ok) console.error(`Could not write the report (${put.status})`);
  // The app stays open: the CI takes a screenshot and checks the stacking, then stops it.
})();
