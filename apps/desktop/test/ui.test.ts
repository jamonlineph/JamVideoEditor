import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { speakerFixtures, tempWorkspace, testMedia } from "../../../packages/engine/test/media.js";
import { AppHarness, clickButton, connectAgent, setSlider } from "./harness.js";

// The speaker model and a two-person recording, cached in .test-media (null offline). The engine
// the app starts inherits JAMCUT_MODEL_DIR, so it finds the model there.
const speakers = await speakerFixtures();
if (speakers) process.env.JAMCUT_MODEL_DIR = speakers.modelDir;

/**
 * End-to-end tests of the desktop app: a hidden Electron window driven over the test IPC channel,
 * with an MCP agent connected to the same engine. Screenshots land in the temp workspace.
 */
describe("desktop app", () => {
  let app: AppHarness;
  let agent: Awaited<ReturnType<typeof connectAgent>>;
  let ws: string;
  const media = testMedia();
  const project = () => app.eval<{ elements: Record<string, Record<string, unknown>>; tracks: { kind: string; elementIds: string[] }[] }>("window.jamcut.live.state.project");
  const mainIds = async () => (await project()).tracks.find((t) => t.kind === "main")!.elementIds;
  const shot = (name: string) => app.capture(path.join(ws, `${name}.png`));

  beforeAll(async () => {
    ws = tempWorkspace("ui");
    app = await AppHarness.launch(ws);
    agent = await connectAgent(ws);
  }, 90_000);

  afterAll(async () => {
    await agent?.close();
    await app?.quit();
  });

  it("opens on the home screen and creates a project from the UI", async () => {
    await app.waitFor(`document.querySelector(".home") && document.body.textContent.includes("No projects yet")`);
    expect(await app.eval(clickButton("New project", ".home-heading"))).toBe(true);
    await app.waitFor(`!!document.querySelector(".setup-dialog[open]")`);
    expect(await app.eval(clickButton("Create project", ".setup-dialog"))).toBe(true);
    await app.waitFor(`!!document.querySelector(".editor .timeline")`);
    expect(await app.eval(`document.querySelector(".inspector-empty strong")?.textContent`)).toBe("Select a clip");
    expect(await app.eval(clickButton("Project settings", ".inspector-empty"))).toBe(true);
    await app.waitFor(`document.querySelector(".inspector .pane")?.textContent.includes("Canvas")`);
  });

  it("returns to projects without closing the live edit and exposes MCP settings", async () => {
    const id = await app.eval<string>(`window.jamcut.live.state.project.id`);
    expect(await app.eval(clickButton("Home", ".editor-titlebar"))).toBe(true);
    await app.waitFor(`!!document.querySelector(".project-card")`);
    expect(await app.eval(`window.jamcut.live.state.appState.openProjectId`)).toBe(id);
    expect(await app.eval(clickButton("MCP settings", ".home-titlebar"))).toBe(true);
    await app.waitFor(`document.querySelector("#mcp-url")?.value.endsWith("/mcp")`);
    expect(await app.eval(`document.querySelector(".mcp-config").value.includes("Bearer ••••••••")`)).toBe(true);
    expect(await app.eval(clickButton("Show token", ".mcp-dialog"))).toBe(true);
    const config = `document.querySelector(".mcp-config").value`;
    const info = () => JSON.parse(fs.readFileSync(path.join(ws, ".engine.json"), "utf8")) as { port: number; token: string };
    const { port, token } = info();
    const url = `http://127.0.0.1:${port}/mcp`;
    await app.waitFor(`${config} === ${JSON.stringify(`claude mcp add --transport http --scope user jamcut ${url} --header "Authorization: Bearer ${token}"`)}`);
    expect(await app.eval(clickButton("Codex", ".mcp-clients"))).toBe(true);
    await app.waitFor(`${config}.includes("[mcp_servers.jamcut]") && ${config}.includes('http_headers = { Authorization = "Bearer ${token}" }')`);
    expect(await app.eval(clickButton("Cursor", ".mcp-clients"))).toBe(true);
    await app.waitFor(`${config}.startsWith("{") && JSON.parse(${config}).mcpServers.jamcut.url === "${url}"`);
    expect(await app.eval(clickButton("Antigravity", ".mcp-clients"))).toBe(true);
    await app.waitFor(`JSON.parse(${config}).mcpServers.jamcut.serverUrl === "${url}"`);

    // A new token asks first, then locks out the old one while the window stays connected.
    expect(await app.eval(clickButton("New token", ".mcp-dialog"))).toBe(true);
    await app.waitFor(`!!document.querySelector(".mcp-replace")`);
    expect(info().token).toBe(token);
    expect(await app.eval(clickButton("Replace token", ".mcp-dialog"))).toBe(true);
    await app.waitFor(`document.querySelector(".mcp-copy-status").textContent.includes("token was replaced") && window.jamcut.live.state.connected && !!document.querySelector(".mcp-config")`);
    expect(info().token).not.toBe(token);
    expect((await fetch(url, { method: "POST", headers: { authorization: `Bearer ${token}` } })).status).toBe(401);
    await agent.close();
    agent = await connectAgent(ws);
    await app.eval(`document.querySelector('button[aria-label="Close MCP settings"]').click()`);
    expect(await app.eval(clickButton("Resume editing", ".resume-project"))).toBe(true);
    await app.waitFor(`!!document.querySelector(".editor .timeline")`);
    expect(await app.eval(`window.jamcut.live.state.project.id`)).toBe(id);
  });

  it("shows media, clips and agent edits live", async () => {
    await app.call("importToMediaPanel", { paths: [media.clipA, media.music] });
    await app.waitFor(`document.querySelectorAll(".media-item").length === 2`);
    const items = await app.call<{ items: { id: string; kind: string }[] }>("mediaPanel");
    const video = items.items.find((m) => m.kind === "video")!.id;
    const music = items.items.find((m) => m.kind === "audio")!.id;
    await app.call("addMedia", { mediaId: video });
    await app.call("addMedia", { mediaId: music, start: 0, role: "music" });
    await app.waitFor(`document.querySelectorAll(".lane.main .clip").length === 1 && document.querySelectorAll(".clip").length === 2`);

    // An agent over MCP edits the same composition: the UI follows, and says who did it.
    await agent.call("addMedia", { mediaId: video });
    await agent.call("addText", { text: "Hello Edits", start: 1, duration: 3 });
    await agent.call("setPlayhead", { seconds: 2 });
    await app.waitFor(`document.querySelectorAll(".lane.main .clip").length === 2 && [...document.querySelectorAll(".clip .name")].some((n) => n.textContent.includes("Hello Edits"))`);
    await app.waitFor(`[...document.querySelectorAll(".toast.agent")].some((t) => t.textContent.includes("test-agent"))`);
    await app.waitFor(`document.querySelector(".transport .time")?.textContent.startsWith("00:02:00")`);
    expect(await app.eval(`window.jamcut.live.state.project.tracks.length`)).toBeGreaterThanOrEqual(3);
  });

  it("draws the composition in the viewport", async () => {
    await app.waitFor(`(() => {
      const gl = document.querySelector("canvas.preview")?.getContext("webgl2");
      if (!gl || !gl.drawingBufferWidth || !gl.drawingBufferHeight) return false;
      const pixel = new Uint8Array(4);
      // Sample the actual preview. Its position shifts when the library or inspector is open.
      gl.readPixels(Math.floor(gl.drawingBufferWidth / 2), Math.floor(gl.drawingBufferHeight / 2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return pixel[0] + pixel[1] + pixel[2] > 80;
    })()`, 20_000);
    const file = path.join(ws, "editor.png");
    await shot("editor");
    expect(fs.statSync(file).size).toBeGreaterThan(10_000);
  });

  it("leaves no gap between the preview and the timeline", async () => {
    await app.waitFor(`!!document.querySelector(".editor > .timeline-resizer")`);
    const gap = await app.eval<number>(`document.querySelector(".editor > .timeline").getBoundingClientRect().top - document.querySelector(".editor > .stage").getBoundingClientRect().bottom`);
    expect(Math.abs(gap)).toBeLessThanOrEqual(1);
  });

  it("edits through the inspector as one undo step per gesture", async () => {
    const [first] = await mainIds();
    await app.call("setSelection", { elementIds: [first] });
    await app.waitFor(`document.querySelector(".inspector .kind")?.textContent.startsWith("video")`);
    expect(await app.eval(clickButton("Color", ".inspector-tabs"))).toBe(true);
    await app.waitFor(`!!document.querySelector(".inspector .panel-list")`);
    expect(await app.eval(clickButton("Adjust", ".panel-list"))).toBe(true);
    await app.waitFor(`!!document.querySelector(".inspector .field input[type=range]")`);
    const before = await app.eval<number>("window.jamcut.live.state.version");
    expect(await app.eval(setSlider("Exposure", 40))).toBe(true);
    await app.waitFor(`window.jamcut.live.state.project.elements[${JSON.stringify(first)}].color.grade.exposure === 40`);
    expect(await app.eval<number>("window.jamcut.live.state.version")).toBe(before + 1);
    await shot("inspector-adjust");
  });

  it("shows rendered previews on effect, transition, filter and LUT tiles, animated on hover", async () => {
    await app.eval(clickButton("Effects", ".tool-rail"));
    for (const [chip, kind] of [["Effects", "effect"], ["Transitions", "transition"], ["Filters", "filter"], ["LUTs", "lut"]] as const) {
      expect(await app.eval(clickButton(chip, ".dock .chips"))).toBe(true);
      // The first tiles get a still rendered by the compositor (a JPEG data URL).
      await app.waitFor(`[...document.querySelectorAll('.dock .tile.preview[data-preview^="${kind}:"] img')].filter((i) => i.src.startsWith("data:image/jpeg")).length >= 4`, 30_000);
    }
    // Hovering a transition plays it.
    await app.eval(clickButton("Transitions", ".dock .chips"));
    const sel = `.dock .tile.preview[data-preview="transition:slide_left"]`;
    await app.waitFor(`!!document.querySelector('${sel} img')`, 30_000);
    await app.eval(`document.querySelector('${sel} img').dispatchEvent(new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body }))`);
    await app.waitFor(`!!document.querySelector('${sel} canvas')`, 5000);
    const frame = `(() => { const d = document.querySelector('${sel} canvas').getContext("2d").getImageData(0, 0, 320, 180).data; let s = 0; for (let i = 0; i < d.length; i += 101) s += d[i]; return s; })()`;
    const seen = new Set<number>();
    for (let i = 0; i < 8 && seen.size < 2; i++) {
      seen.add(await app.eval<number>(frame));
      await new Promise((r) => setTimeout(r, 300));
    }
    expect(seen.size).toBeGreaterThan(1);
    await app.eval(`document.querySelector('${sel} canvas').dispatchEvent(new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }))`);
    await app.waitFor(`!!document.querySelector('${sel} img')`, 5000);
    await shot("previews");
  }, 90_000);

  it("saves looks, applies one to every clip, and puts looks on a layer when nothing is selected", async () => {
    const before = await project();
    const colored = Object.values(before.elements).filter((e) => "color" in e).map((e) => e.id as string);
    const main = await mainIds();
    expect(main.length).toBeGreaterThanOrEqual(2);
    const filterOf = async (id: string) => ((await project()).elements[id].color as { filter?: { id: string; intensity: number } }).filter;
    const version = () => app.eval<number>(`window.jamcut.live.state.version`);
    const tile = (kind: string, id: string) => `.dock .tile.preview[data-preview="${kind}:${id}"]`;
    const click = (sel: string) => app.eval(`document.querySelector('${sel}').click()`);
    const shown = (kind: string) => app.eval<string[]>(`[...document.querySelectorAll('.dock .tile.preview[data-preview^="${kind}:"]')].map((x) => x.dataset.preview.split(":")[1])`);

    await app.eval(clickButton("Filters", ".dock .chips"));
    const [first, second] = (await shown("filter")).slice(0, 2);

    // Saved: in the library, in the settings file, and for agents.
    await click(`${tile("filter", second)} .save-item`);
    await app.waitFor(`!!document.querySelector('${tile("filter", second)} .save-item.on')`);
    expect(await app.eval(clickButton("Saved", ".library-groups"))).toBe(true);
    await expect.poll(() => shown("filter")).toEqual([second]);
    expect(JSON.parse(fs.readFileSync(path.join(ws, "settings.json"), "utf8")).saved.filters).toEqual([second]);
    expect((await agent.call<{ saved: { filters: string[] } }>("appState")).saved.filters).toEqual([second]);
    expect(await project()).toEqual(before);

    // Apply to all copies the strength, and is one undo step.
    await app.call("setSelection", { elementIds: [main[0]] });
    await app.waitFor(`document.querySelector(".library-target")?.textContent.includes("Applies to")`);
    await click(tile("filter", second));
    await expect.poll(() => filterOf(main[0])).toMatchObject({ id: second });
    await app.call("applyFilter", { elementId: main[0], filterId: second, intensity: 40 });
    await app.waitFor(`!document.querySelector(".library-target button:nth-child(2)").disabled`);
    const v = await version();
    expect(await app.eval(clickButton("Apply to all", ".library-target"))).toBe(true);
    await expect.poll(async () => Promise.all(colored.map(filterOf))).toEqual(colored.map(() => ({ id: second, intensity: 40 })));
    expect(await version()).toBe(v + 1);
    await app.call("undo");
    await app.eval(clickButton("None", ".library-target"));
    await expect.poll(() => filterOf(main[0])).toBeUndefined();

    // Nothing selected: a layer at the playhead takes the look, and the next pick changes that layer.
    await app.call("setSelection", { elementIds: [] });
    await app.waitFor(`document.querySelector(".library-target")?.textContent.includes("Nothing selected")`);
    await app.eval(clickButton("All", ".library-groups"));
    await app.waitFor(`!!document.querySelector('${tile("filter", first)}')`);
    const count = Object.keys((await project()).elements).length;
    const layers = async () => Object.values((await project()).elements).filter((e) => e.type === "adjustment") as { id: string; color: { filter?: { id: string } } }[];
    await click(tile("filter", first));
    await expect.poll(async () => (await layers()).map((l) => l.color.filter?.id)).toEqual([first]);
    await app.waitFor(`document.querySelector(".library-target")?.textContent.includes("Applies to")`);
    await click(tile("filter", second));
    await expect.poll(async () => (await layers()).map((l) => l.color.filter?.id)).toEqual([second]);
    expect(Object.keys((await project()).elements)).toHaveLength(count + 1);

    // Recent: newest first, without repeats.
    expect(await app.eval(clickButton("Recent", ".library-groups"))).toBe(true);
    await expect.poll(async () => (await shown("filter")).slice(0, 2)).toEqual([second, first]);

    // Back to how the project was.
    for (let i = 0; i < 12 && JSON.stringify((await project()).elements) !== JSON.stringify(before.elements); i++) await app.call("undo");
    await expect.poll(project).toEqual(before);
    await app.call("saveLibraryItem", { kind: "filters", id: second, saved: false });
  });

  it("double-clicking a slider restores its default", async () => {
    const [first] = await mainIds();
    await app.call("setSelection", { elementIds: [first] });
    await app.waitFor(`!!document.querySelector(".inspector-tabs")`);
    expect(await app.eval(clickButton("Layout", ".inspector-tabs"))).toBe(true);
    await app.waitFor(`!!document.querySelector(".panel-list")`);
    expect(await app.eval(clickButton("Transform", ".panel-list"))).toBe(true);
    const scaleInput = `[...document.querySelectorAll(".inspector .field")].find((f) => f.querySelector("label")?.textContent?.trim().endsWith("Scale")).querySelector("input")`;
    await app.eval(`(() => {
      const input = ${scaleInput};
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "2.5");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
    })()`);
    await app.waitFor(`window.jamcut.live.state.project.elements[${JSON.stringify(first)}].transform.scale > 2`);
    await app.eval(`${scaleInput}.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))`);
    await app.waitFor(`window.jamcut.live.state.project.elements[${JSON.stringify(first)}].transform.scale === 1`);
  });

  it("animates a title from the inspector, and turns a caption into one", async () => {
    const { elementIds: [caption] } = await agent.call<{ elementIds: string[] }>("addCaptions", { segments: [{ start: 0, end: 2, words: [{ text: "warm", start: 0, end: 0.5 }, { text: "bread", start: 1, end: 2 }] }], styleId: "karaoke" });
    const titles = () => app.eval<{ id: string; text: string; wordTimes?: number[]; animation: Record<string, unknown> }[]>(`Object.values(window.jamcut.live.state.project.elements).filter((e) => e.type === "text" && e.text === "warm bread")`);
    const open = async (id: string, tab: string, panel: string, text: string) => {
      await app.call("setSelection", { elementIds: [id] });
      await app.waitFor(`!!document.querySelector(".inspector-tabs")`);
      await app.waitFor(clickButton(tab, ".inspector-tabs"));
      await app.waitFor(clickButton(panel, ".inspector .panel-list"));
      await app.waitFor(`document.querySelector(".inspector")?.textContent.includes(${JSON.stringify(text)})`);
    };
    await open(caption, "Text", "Transcript", "Turn into a title");
    expect(await app.eval(clickButton("Turn into a title", ".inspector"))).toBe(true);
    await expect.poll(async () => (await titles())[0]?.wordTimes).toEqual([0, 1]);
    const { id } = (await titles())[0];
    await open(id, "Animate", "Animation", "Loop");
    await app.waitFor(`!!document.querySelector('.text-animation select[aria-label="Out"]')`);
    await app.eval(`(() => { const s = document.querySelector('.text-animation select[aria-label="Out"]'); s.value = "slide_out"; s.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    await app.waitFor(`[...document.querySelectorAll(".inspector .field label")].some((l) => l.textContent === "Direction")`);
    expect(await app.eval(setSlider("Direction", 180))).toBe(true);
    await expect.poll(async () => (await titles())[0].animation).toMatchObject({ in: { id: "karaoke" }, out: { id: "slide_out", params: { angle: 180 } } });
    await shot("text-animation");
    // The inspector reopens the section used last, so go back to the text.
    await app.eval(clickButton("Text", ".inspector-tabs"));
    await app.waitFor(`!document.querySelector(".text-animation")`);
    await app.call("delete", { elementIds: [id] });
  });

  it("changes the direction of a wipe in the inspector", async () => {
    const [first] = await mainIds();
    await app.call("addTransition", { fromElementId: first, type: "wipe_left" });
    await app.call("setSelection", { elementIds: [first] });
    expect(await app.eval(clickButton("Effects", ".inspector-tabs"))).toBe(true);
    await app.waitFor(`document.querySelector(".panel-list")?.textContent.includes("Transitions")`);
    expect(await app.eval(clickButton("Transitions", ".panel-list"))).toBe(true);
    await app.waitFor(`[...document.querySelectorAll(".inspector .field label")].some((l) => l.textContent === "Direction")`);
    expect(await app.eval(setSlider("Direction", 90))).toBe(true);
    const tr = `window.jamcut.live.state.project.transitions[0]`;
    await app.waitFor(`${tr}.params?.angle === 90`);
    expect(await app.eval(setSlider("Softness", 40))).toBe(true);
    await app.waitFor(`${tr}.params.softness === 40 && ${tr}.params.angle === 90`);
    await app.call("addTransition", { fromElementId: first, type: "none" });
  });

  it("drags a transition longer as one undo step, and puts it on every cut", async () => {
    const [first] = await mainIds();
    await app.call("addTransition", { fromElementId: first, type: "pan_left", durationSeconds: 0.2, params: { blur: 40 } });
    const length = () => app.eval<number>(`window.jamcut.live.state.project.transitions.find((x) => x.fromElementId === ${JSON.stringify(first)})?.durationSeconds ?? 0`);
    await app.waitFor(`!!document.querySelector(".tr-end.r")`);
    await app.eval(`document.querySelector(".tr-end.r").scrollIntoView({ inline: "center" }); 0`);
    const at = await app.eval<{ x: number; y: number }>(`(({ x, y, width, height }) => ({ x: x + width / 2, y: y + height / 2 }))(document.querySelector(".tr-end.r").getBoundingClientRect())`);
    const version = await app.eval<number>(`window.jamcut.live.state.version`);
    const mouse = (type: string, x: number) => app.cdp("Input.dispatchMouseEvent", { type, x, y: at.y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1 });
    await mouse("mousePressed", at.x);
    for (const d of [4, 8, 12]) await mouse("mouseMoved", at.x + d);
    await app.waitFor(`!!document.querySelector(".tr-length")`);
    expect(await length()).toBe(0.2);
    await mouse("mouseReleased", at.x + 12);
    await expect.poll(length).toBeGreaterThan(0.21);
    expect(await app.eval<number>(`window.jamcut.live.state.version`)).toBe(version + 1);
    expect(await app.eval(`window.jamcut.live.state.project.transitions[0].params.blur`)).toBe(40);
    await app.call("undo");
    await expect.poll(length).toBe(0.2);

    await app.call("setSelection", { elementIds: [first] });
    await app.waitFor(`[...document.querySelectorAll(".inspector button")].some((b) => b.textContent === "Apply to all cuts")`);
    expect(await app.eval(clickButton("Apply to all cuts", ".inspector"))).toBe(true);
    const cuts = (await mainIds()).length - 1;
    await expect.poll(() => app.eval<number>(`window.jamcut.live.state.project.transitions.filter((x) => x.type === "pan_left" && x.params?.blur === 40).length`)).toBe(cuts);
    await app.call("undo");
    await app.call("addTransition", { fromElementId: first, type: "none" });
  });

  it("names an effect's settings, sets its length and warns about fast flashing", async () => {
    const [first] = await mainIds();
    const before = await app.eval<number>(`window.jamcut.live.state.project.elements[${JSON.stringify(first)}].effects?.length ?? 0`);
    await app.call("applyEffect", { elementId: first, effectId: "fade_in" });
    await app.call("applyEffect", { elementId: first, effectId: "strobe" });
    await app.call("setSelection", { elementIds: [first] });
    expect(await app.eval(clickButton("Effects", ".inspector-tabs"))).toBe(true);
    await app.waitFor(`document.querySelector(".panel-list")?.textContent.includes("Effects")`);
    await app.eval(clickButton("Effects", ".panel-list"));
    await app.waitFor(`[...document.querySelectorAll(".inspector .field label")].some((l) => l.textContent === "Per second")`);
    const fx = (id: string) => `window.jamcut.live.state.project.elements[${JSON.stringify(first)}].effects?.find((x) => x.effectId === "${id}")`;
    expect(await app.eval(setSlider("Length (s)", 1.5))).toBe(true);
    await app.waitFor(`${fx("fade_in")}?.params.length === 1.5`);
    expect(await app.eval<boolean>(`!!document.querySelector(".flash-warning")`)).toBe(false);
    expect(await app.eval(setSlider("Per second", 8))).toBe(true);
    await app.waitFor(`!!document.querySelector(".flash-warning")`);
    for (let i = 0; i < 4; i++) await app.call("undo", {});
    await app.waitFor(`(window.jamcut.live.state.project.elements[${JSON.stringify(first)}].effects?.length ?? 0) === ${before}`);
  });

  it("changes several selected clips as one undo step", async () => {
    const before = await project();
    const ids = Object.values(before.elements).filter((e) => "opacity" in e).map((e) => e.id as string);
    expect(ids.length).toBeGreaterThanOrEqual(3);
    const field = async (key: string) => Object.values((await project()).elements).filter((e) => key in e).map((e) => e[key]);
    const version = () => app.eval<number>(`window.jamcut.live.state.version`);
    await app.call("setSelection", { elementIds: Object.keys(before.elements) });
    await app.waitFor(`[...document.querySelectorAll(".inspector button")].some((b) => b.textContent === "Mute all")`);

    const v = await version();
    expect(await app.eval(setSlider("Opacity", 0.5))).toBe(true);
    await expect.poll(() => field("opacity")).toEqual(ids.map(() => 0.5));
    expect(await version()).toBe(v + 1);
    await app.call("undo");
    await expect.poll(project).toEqual(before);

    expect(await app.eval(clickButton("Mute all", ".inspector"))).toBe(true);
    await expect.poll(async () => (await field("muted")).every((m) => m === true)).toBe(true);
    await app.call("undo");
    await expect.poll(project).toEqual(before);

    // A locked track keeps its clips, and does not stop the rest.
    const main = (await app.eval<{ id: string; kind: string }[]>("window.jamcut.live.state.project.tracks")).find((t) => t.kind === "main")!.id;
    await app.call("setTrackFlags", { trackId: main, locked: true });
    await app.waitFor(`window.jamcut.live.state.project.tracks.find((t) => t.kind === "main").locked`);
    expect(await app.eval(setSlider("Opacity", 0.5))).toBe(true);
    const onMain = new Set(await mainIds());
    await expect.poll(async () => { const p = await project(); return ids.map((id) => p.elements[id].opacity); }).toEqual(ids.map((id) => (onMain.has(id) ? before.elements[id].opacity : 0.5)));
    await app.call("undo");
    await app.call("undo");
    await expect.poll(project).toEqual(before);
  });

  it("trims a clip by dragging its edge on the timeline", async () => {
    const [first] = await mainIds();
    const before = (await project()).elements[first].duration as number;
    const dragged = await app.eval(`(() => {
      const handle = document.querySelector('.clip[data-id=${JSON.stringify(first)}] .trim.r');
      const lanes = document.querySelector(".lanes");
      if (!handle) return false;
      const r = handle.getBoundingClientRect();
      const y = r.top + r.height / 2;
      const opts = (x) => ({ bubbles: true, clientX: x, clientY: y, pointerId: 7 });
      handle.dispatchEvent(new PointerEvent("pointerdown", opts(r.right - 2)));
      lanes.dispatchEvent(new PointerEvent("pointermove", opts(r.right - 62)));
      lanes.dispatchEvent(new PointerEvent("pointerup", opts(r.right - 62)));
      return true;
    })()`);
    expect(dragged).toBe(true);
    await app.waitFor(`window.jamcut.live.state.project.elements[${JSON.stringify(first)}].duration < ${before - 0.5}`);
    const after = (await project()).elements[first].duration as number;
    expect(after).toBeCloseTo(before - 1, 1); // 60 px at the default 60 px/s
  });

  it("splits with the keyboard and undoes with Cmd+Z", async () => {
    await app.call("setSelection", { elementIds: [] });
    await app.call("setPlayhead", { seconds: 2 });
    await app.waitFor(`document.querySelector(".transport .time")?.textContent.startsWith("00:02:00")`);
    const count = (await mainIds()).length;
    await app.eval(`window.dispatchEvent(new KeyboardEvent("keydown", { key: "s" }))`);
    await app.waitFor(`document.querySelectorAll(".lane.main .clip").length === ${count + 1}`);
    await app.eval(`window.dispatchEvent(new KeyboardEvent("keydown", { key: "z", metaKey: true }))`);
    await app.waitFor(`document.querySelectorAll(".lane.main .clip").length === ${count}`);
  });

  it("restarts a crashed engine and reconnects without losing the project", async () => {
    const before = await mainIds();
    const engine = JSON.parse(fs.readFileSync(path.join(ws, ".engine.json"), "utf8")) as { pid: number };
    process.kill(engine.pid, "SIGKILL");
    await app.waitFor(`!window.jamcut.live.state.connected`, 5000);
    await app.waitFor(`window.jamcut.live.state.connected && window.jamcut.live.state.project`, 30_000);
    expect(await mainIds()).toEqual(before);
    const fresh = JSON.parse(fs.readFileSync(path.join(ws, ".engine.json"), "utf8")) as { pid: number };
    expect(fresh.pid).not.toBe(engine.pid);
    // The agent rejoins the new engine.
    await agent.close();
    agent = await connectAgent(ws);
    expect((await agent.call<{ project: { id: string } }>("get_project")).project.id).toBeTruthy();
  }, 60_000);

  it("records a voiceover an agent asks for (fake microphone)", async () => {
    const start = await agent.call<{ recording: boolean; start: number }>("startVoiceoverRecording", { start: 0.5, preRollSeconds: 0 });
    expect(start.recording).toBe(true);
    await app.waitFor(`!!document.querySelector(".recorder")`);
    await new Promise((r) => setTimeout(r, 1500));
    const take = await agent.call<{ path: string; durationSeconds: number }>("stopVoiceoverRecording");
    expect(fs.existsSync(take.path)).toBe(true);
    expect(take.durationSeconds).toBeGreaterThan(1);
    const vo = Object.values((await project()).elements).find((e) => e.type === "audio" && e.role === "voiceover");
    expect(vo).toBeDefined();
    expect(vo!.start).toBeCloseTo(0.5, 2);
  }, 60_000);

  it("searches bundled fonts and edits a title's style", async () => {
    await app.call("newProject", { name: "Typography" });
    const { elementId } = await app.call<{ elementId: string }>("addText", { text: "Hello Edits", start: 0, duration: 2 });
    const titleId = JSON.stringify(elementId);
    await app.call("setSelection", { elementIds: [elementId] });
    await app.waitFor(`!!document.querySelector(".inspector .panel-list")`);
    expect(await app.eval(clickButton("Style", ".panel-list"))).toBe(true);
    await app.waitFor(`!!document.querySelector(".inspector .text-style-font-trigger")`);
    await app.eval(`document.querySelector(".text-style-font-trigger").click()`);
    await app.waitFor(`!!document.querySelector('[aria-label="Search fonts"]')`);
    // About 115 fonts are listed by group; only the ones in view are loaded.
    expect(await app.eval<number>(`document.querySelectorAll(".text-style-font-list button").length`)).toBeGreaterThan(110);
    // The row of groups scrolls by itself and does not widen the panel.
    expect(await app.eval(`(() => { const list = document.querySelector(".text-style-font-list").getBoundingClientRect(); const panel = document.querySelector(".inspector").getBoundingClientRect(); return list.left >= panel.left && list.right <= panel.right + 1; })()`)).toBe(true);
    await app.eval(clickButton("Blackletter", ".text-style-font-picker .chips"));
    await app.waitFor(`document.querySelectorAll(".text-style-font-list button").length === 4`);
    await app.waitFor(`[...document.fonts].some((f) => f.family.includes("Pirata One") && f.status === "loaded")`);
    expect(await app.eval(`[...document.fonts].filter((f) => /Noto Sans JP|Creepster|VT323/.test(f.family) && f.status !== "unloaded").map((f) => f.family)`)).toEqual([]);
    await app.eval(clickButton("All", ".text-style-font-picker .chips"));
    await app.eval(`(() => {
      const search = document.querySelector('[aria-label="Search fonts"]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(search, "bebas");
      search.dispatchEvent(new Event("input", { bubbles: true }));
    })()`);
    await app.waitFor(`document.querySelectorAll(".text-style-font-list button").length === 1`);
    expect(await app.eval(`document.querySelector('.text-style-font-list button[aria-label="Bebas Neue"] .text-style-sample').textContent`)).toBe("Hello Edits");
    await app.eval(`document.querySelector('.text-style-font-list button[aria-label="Bebas Neue"]').click()`);
    await app.waitFor(`window.jamcut.live.state.project.elements[${titleId}].style.fontFamily === "Bebas Neue"`);
    expect(await app.eval<number>(`window.jamcut.live.state.project.elements[${titleId}].style.fontWeight`)).toBe(400);
    expect(await app.eval(`!!document.querySelector('.text-style-toggles button[disabled]')`)).toBe(true);

    const before = await app.eval<number>("window.jamcut.live.state.version");
    await app.eval(`(() => {
      const range = [...document.querySelectorAll('.text-style-control')].find((field) => field.querySelector('label')?.textContent === "Size (%)").querySelector('input[type="range"]');
      const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      for (const value of ["8", "9", "10"]) {
        set.call(range, value);
        range.dispatchEvent(new Event("input", { bubbles: true }));
      }
      range.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
    })()`);
    await app.waitFor(`window.jamcut.live.state.project.elements[${titleId}].style.fontSizeNorm === 0.1`);
    expect(await app.eval<number>("window.jamcut.live.state.version")).toBe(before + 1);

    // A gradient on and off, from its switch.
    const gradient = () => app.eval<{ colors: string[] } | undefined>(`window.jamcut.live.state.project.elements[${titleId}].style.gradient`);
    const toggle = `[...document.querySelectorAll(".text-style-effect-toggle")].find((l) => l.textContent === "Color the letters with a gradient").querySelector("input").click()`;
    await app.eval(toggle);
    await expect.poll(async () => (await gradient())?.colors.length).toBe(2);
    await app.eval(toggle);
    await expect.poll(async () => (await gradient()) ?? null).toBe(null);

    // Small drawings at the corners, from their list.
    await app.eval(`(() => {
      const select = document.querySelector("#text-style-accents");
      select.value = "hearts";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    })()`);
    await app.waitFor(`window.jamcut.live.state.project.elements[${titleId}].style.accents?.type === "hearts"`);

    // Renaming the clip from the top of the inspector.
    await app.eval(`document.querySelector(".inspector-selection-name").click()`);
    await app.waitFor(`!!document.querySelector(".inspector-name-input")`);
    await app.eval(`(() => {
      const input = document.querySelector(".inspector-name-input");
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, "Opening title");
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.focus();
      input.dispatchEvent(new FocusEvent("focusout", { bubbles: true }));
    })()`);
    await app.waitFor(`window.jamcut.live.state.project.elements[${titleId}].name === "Opening title"`);
  });

  it("cuts a multicam clip between angles from the inspector and the number keys", async () => {
    const imp = await agent.call<{ media: { id: string }[] }>("importToMediaPanel", { paths: [media.clipA, media.clipB] });
    const [a, b] = imp.media.map((m) => m.id);
    const mc = await agent.call<{ groupId: string; videoElementId: string }>("createMulticam", { name: "Talk", angles: [{ mediaId: a, offsetSeconds: 0, label: "Wide" }, { mediaId: b, offsetSeconds: 0.5, label: "Close" }] });
    // The agent's call returns before the window has the change: wait for it there.
    await app.waitFor(`!!window.jamcut.live.state.project.elements[${JSON.stringify(mc.videoElementId)}]`);
    const el = (await project()).elements[mc.videoElementId] as { start: number; duration: number };
    await app.call("setSelection", { elementIds: [mc.videoElementId] });
    await app.waitFor(`document.querySelectorAll(".angle-buttons button").length === 2`);
    expect(await app.eval(`document.querySelector(".angle-buttons button.on .angle-label").textContent`)).toBe("Wide");
    const count = (await mainIds()).length;
    await app.call("setPlayhead", { seconds: el.start + 1 });
    await app.waitFor(`Math.abs(window.jamcut.ui.get().playhead - ${el.start + 1}) < 1e-3`);
    await app.eval(`document.querySelectorAll(".angle-buttons button")[1].click()`);
    await app.waitFor(`window.jamcut.live.state.project.tracks.find((t) => t.kind === "main").elementIds.length === ${count + 1}`);
    await app.waitFor(`document.querySelector(".angle-buttons button.on .angle-label")?.textContent === "Close"`);
    await shot("multicam-inspector");
    // Number keys cut back while playing through.
    await app.call("setPlayhead", { seconds: el.start + 2 });
    await app.waitFor(`Math.abs(window.jamcut.ui.get().playhead - ${el.start + 2}) < 1e-3`);
    await app.eval(`window.dispatchEvent(new KeyboardEvent("keydown", { key: "1" }))`);
    await app.waitFor(`window.jamcut.live.state.project.tracks.find((t) => t.kind === "main").elementIds.length === ${count + 2}`);
    const angles = await app.eval<number[]>(`window.jamcut.live.state.project.tracks.find((t) => t.kind === "main").elementIds.map((id) => window.jamcut.live.state.project.elements[id]).filter((e) => e.multicam?.groupId === ${JSON.stringify(mc.groupId)}).map((e) => e.multicam.angle)`);
    expect(angles).toEqual([0, 1, 0]);
  });

  it("groups clips into a compound clip and breaks it apart from the inspector", async () => {
    const [first] = await mainIds();
    const title = (await agent.call<{ elementId: string }>("addText", { text: "Grouped", start: 0, duration: 1.5 })).elementId;
    await app.call("setSelection", { elementIds: [first, title] });
    await app.waitFor(`!!document.querySelector(".inspector .kind")?.textContent.startsWith("Selection")`);
    expect(await app.eval(clickButton("Group into compound clip", ".inspector"))).toBe(true);
    await app.waitFor(`window.jamcut.live.state.project.elements[window.jamcut.live.state.project.tracks[0].elementIds[0]]?.type === "compound"`);
    await app.waitFor(`!!document.querySelector(".compound-strip")`);
    expect(await app.eval(`document.querySelector(".compound-strip .muted").textContent`)).toMatch(/^2 clips inside/);
    expect(await app.eval(`!!document.querySelector(".lane.main .clip-compound")`)).toBe(true);
    await shot("compound-inspector");
    expect(await app.eval(clickButton("Break apart", ".compound-strip"))).toBe(true);
    await app.waitFor(`window.jamcut.live.state.project.elements[window.jamcut.live.state.project.tracks[0].elementIds[0]]?.type === "video"`);
    expect(await app.eval(`Object.keys(window.jamcut.live.state.project.sequences ?? {}).length`)).toBe(0);
  });

  it.runIf(speakers)("finds two speakers from project settings and renames one", async () => {
    await app.call("importToMediaPanel", { paths: [speakers!.twoSpeakers] });
    const mediaId = await app.eval<string>(`Object.values(window.jamcut.live.state.project.media).find((m) => m.name.startsWith("two-speakers")).id`);
    await agent.call("addMedia", { mediaId });
    await app.call("setSelection", { elementIds: [] });
    await app.waitFor(`!!document.querySelector(".inspector-empty")`);
    expect(await app.eval(clickButton("Project settings", ".inspector-empty"))).toBe(true);
    await app.waitFor(`document.querySelector(".inspector .pane")?.textContent.includes("Speakers")`);
    await app.eval(`(() => { const s = document.querySelector('select[aria-label="Number of speakers"]'); s.value = "2"; s.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    expect(await app.eval(clickButton("Find speakers", ".inspector"))).toBe(true);
    await app.waitFor(`document.querySelectorAll(".speaker-row").length === 2`, 120_000);
    await app.eval(`(() => { const i = document.querySelector('input[aria-label="Name of speaker 2"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, "Guest"); i.dispatchEvent(new Event("input", { bubbles: true })); i.dispatchEvent(new FocusEvent("focusout", { bubbles: true })); })()`);
    // The box shows the typed name at once; the engine has it when the rename call finishes.
    await expect.poll(async () => (await agent.call<{ speakers: { name: string }[] }>("getSpeakers")).speakers.map((s) => s.name), { timeout: 10_000 }).toEqual(["Speaker 1", "Guest"]);
    await app.eval(`document.querySelector(".speaker-list").scrollIntoView()`);
    await shot("speakers");
  }, 150_000);
  it("switches the interface to Spanish from Home settings and back", async () => {
    const pick = (value: string) =>
      app.eval(`(() => { const s = document.querySelector('select[aria-label="${value === "en" ? "Idioma" : "Language"}"]'); s.value = "${value}"; s.dispatchEvent(new Event("change", { bubbles: true })); })()`);
    // Nothing selected, whatever earlier tests left (the speakers test is skipped when its
    // recording cannot be downloaded), so the editor shows the empty Inspector checked below.
    await app.call("setSelection", { elementIds: [] });
    expect(await app.eval(clickButton("Home", ".editor-titlebar"))).toBe(true);
    await app.waitFor(`!!document.querySelector(".home-nav")`);
    expect(await app.eval(clickButton("Settings", ".home-nav"))).toBe(true);
    await app.waitFor(`!!document.querySelector('select[aria-label="Language"]')`);
    await pick("es");
    // The page reloads in Spanish; the engine and the open project stay as they were.
    await app.waitFor(`document.documentElement.lang === "es" && !!document.querySelector(".home-nav")?.textContent.includes("Ajustes")`, 30_000);
    expect(await app.eval(clickButton("Ajustes", ".home-nav"))).toBe(true);
    await app.waitFor(`document.querySelector(".home-heading h1")?.textContent === "Ajustes"`);
    expect(await app.eval(`document.querySelector('select[aria-label="Idioma"]').value`)).toBe("es");
    await shot("settings-es");
    expect(await app.eval(clickButton("Proyectos", ".home-nav"))).toBe(true);
    await app.waitFor(`!!document.querySelector(".resume-project")`);
    await shot("home-es");
    expect(await app.eval(clickButton("Seguir editando", ".resume-project"))).toBe(true);
    await app.waitFor(`!!document.querySelector(".editor .timeline")`);
    await app.waitFor(`document.querySelector(".inspector-empty strong")?.textContent === "Selecciona un clip"`);
    await shot("editor-es");
    expect(await app.eval(clickButton("Inicio", ".editor-titlebar"))).toBe(true);
    await app.waitFor(`!!document.querySelector(".home-nav")`);
    expect(await app.eval(clickButton("Ajustes", ".home-nav"))).toBe(true);
    await app.waitFor(`!!document.querySelector('select[aria-label="Idioma"]')`);
    await pick("en");
    await app.waitFor(`document.documentElement.lang === "en" && !!document.querySelector(".home-nav")?.textContent.includes("Settings")`, 30_000);
    expect(await app.eval(`document.querySelector(".home-nav").textContent`)).toContain("Settings");
  }, 90_000);
});
