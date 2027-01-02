import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { tempWorkspace, testMedia } from "../../../packages/engine/test/media.js";
import { AppHarness } from "./harness.js";

type Clip = { id: string; type: string; start: number; duration: number };
type Box = { x: number; y: number; width: number; height: number };

/** The editor on the three screens it is made for. Everything on the small ones is done with real touches. */
describe("screen sizes", () => {
  let app: AppHarness;
  let ws: string;
  const media = testMedia();
  const clips = () => app.eval<Clip[]>(`Object.values(window.jamcut.live.state.project.elements).map(({ id, type, start, duration }) => ({ id, type, start, duration }))`);
  const selection = () => app.eval<string[]>(`window.jamcut.live.state.appState.selection.elementIds`);
  const rect = (selector: string) => app.eval<Box>(`(({ x, y, width, height }) => ({ x, y, width, height }))(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`);
  const until = async (what: string, check: () => Promise<boolean>) => {
    for (let i = 0; i < 100; i++) {
      if (await check()) return;
      await new Promise((r) => setTimeout(r, 100));
    }
    throw new Error(`Timed out waiting for ${what}`);
  };
  const tool = (name: string) => app.tap(".phone-toolbar button", name);
  /** Buttons a finger would miss, in everything on screen. */
  const tooSmall = () => app.eval<string[]>(`[...document.querySelectorAll(".editor-shell button, .editor-shell summary, dialog[open] button")]
    .filter((e) => e.offsetParent && getComputedStyle(e).visibility !== "hidden" && !e.closest(".lanes"))
    .map((e) => [e, e.getBoundingClientRect()])
    .filter(([, r]) => r.width < 43.5 || r.height < 43.5)
    .map(([e, r]) => (e.getAttribute("aria-label") ?? e.textContent).trim() + " " + Math.round(r.width) + "x" + Math.round(r.height))`);
  const sideways = () => app.eval<number>(`document.documentElement.scrollWidth - innerWidth`);

  beforeAll(async () => {
    ws = tempWorkspace("phone");
    app = await AppHarness.launch(ws);
  }, 90_000);
  afterAll(async () => {
    await app?.quit();
  });

  it("makes a video by touch alone on a phone (412×915)", { timeout: 150_000 }, async () => {
    await app.screen(412, 915, true);
    await app.tap(".home-heading button", "New project");
    await app.tap(".setup-dialog button", "Create project");
    await app.waitFor(`!!document.querySelector(".phone-toolbar")`);

    // Preview, timeline and toolbar from top to bottom.
    const [stage, timeline, bar] = [await rect(".stage"), await rect(".timeline"), await rect(".phone-toolbar")];
    expect(stage.y + stage.height).toBeLessThanOrEqual(timeline.y + 1);
    expect(timeline.y + timeline.height).toBeLessThanOrEqual(bar.y + 1);
    expect(bar.y + bar.height).toBeCloseTo(915, 0);

    // Import, and put the clip on the timeline.
    await app.pick([media.clipA]);
    await tool("Import");
    await app.waitFor(`document.querySelectorAll(".trim-dialog[open] .trim-handle").length === 2`);
    expect(await tooSmall()).toEqual([]);
    await app.tap(".trim-dialog button", "Add to the timeline");
    await until("the clip", async () => (await clips()).length === 1);
    const [video] = await clips();
    await app.tap(".sheet-close");

    // Nothing selected: what to add. A tap on the clip: what to do with it.
    await app.touch([{ from: [20, (await rect(".ruler")).y + 15] }]);
    const clip = await app.box(".clip.clip-video");
    await app.touch([{ from: [clip.x + 60, clip.cy] }]);
    await until("the selection", async () => (await selection()).includes(video.id));
    await app.waitFor(`document.querySelector(".phone-toolbar")?.textContent.includes("Speed")`);

    // Trim with the finger-sized handle.
    const handle = await rect(".touch-trim.r");
    expect(handle.width).toBeGreaterThanOrEqual(44);
    await app.touch([{ from: [handle.x + 12, handle.y + 30], to: [handle.x - 48, handle.y + 30] }]);
    await until("the trim", async () => (await clips())[0].duration < video.duration - 0.5);

    // Split at the playhead.
    const ruler = await rect(".ruler");
    await app.touch([{ from: [ruler.x + 60, ruler.y + 15] }]);
    await app.tap(".timeline .bar button", "Split at playhead");
    await until("the split", async () => (await clips()).filter((c) => c.type === "video").length === 2);

    // The timeline tools, with a finger.
    const videos = async () => (await clips()).filter((c) => c.type === "video").sort((a, b) => a.start - b.start);
    const use = async (name: string) => {
      await app.eval(`document.querySelector('.timeline-tools button[aria-label="${name}"]').scrollIntoView({ inline: "center", block: "nearest" })`);
      await app.tap(`.timeline-tools button[aria-label="${name}"]`);
      await app.waitFor(`document.querySelector('.timeline-tools button[aria-label="${name}"]').getAttribute("aria-checked") === "true"`);
    };
    const [left, right] = await videos();
    const on = async (seconds: number): Promise<[number, number]> => {
      const r = await rect(".lane.main");
      return [r.x + seconds * (await app.eval<number>("window.jamcut.ui.get().pxPerSecond")), r.y + 50];
    };
    await use("Blade tool");
    await app.touch([{ from: await on(right.start + right.duration / 2) }]);
    await until("the blade's cut", async () => (await videos()).length === 3);
    await app.call("undo");
    await until("the cut undone", async () => (await videos()).length === 2);
    await use("Trim tool");
    await app.touch([{ from: await on(left.start + 0.4) }]);
    await until("the left clip selected", async () => (await selection()).includes(left.id));
    const edge = await rect(".touch-trim.r");
    await app.touch([{ from: [edge.x + 25, edge.y + 30], to: [edge.x + 45, edge.y + 30] }]);
    await until("the rolled cut", async () => (await videos())[1].start > right.start + 0.1);
    expect((await videos()).reduce((sum, c) => sum + c.duration, 0)).toBeCloseTo(left.duration + right.duration, 4);
    await app.call("undo");
    const inPoint = () => app.eval<number>(`window.jamcut.live.state.project.elements[${JSON.stringify(right.id)}].sourceInSourceSeconds`);
    const before = await inPoint();
    const from = await on(right.start + right.duration / 2);
    await app.touch([{ from, to: [from[0] + 25, from[1]] }], 600);
    await until("the slip", async () => (await inPoint()) < before - 0.1);
    await app.call("undo");
    await use("Hand tool");
    const zoomed = await app.eval<number>("window.jamcut.ui.get().pxPerSecond");
    await app.eval(`window.jamcut.ui.set({ pxPerSecond: 400 })`);
    await app.waitFor(`document.querySelector(".lanes").scrollWidth > 900`);
    const lane = await rect(".lanes");
    await app.touch([{ from: [lane.x + 200, (await on(0))[1]], to: [lane.x + 100, (await on(0))[1]] }]);
    await until("the scroll", () => app.eval<boolean>(`document.querySelector(".lanes").scrollLeft > 50`));
    await app.eval(`window.jamcut.ui.set({ pxPerSecond: ${zoomed} }); document.querySelector(".lanes").scrollLeft = 0`);
    await use("Select tool");

    // Two fingers on the preview zoom and move it, and Fit brings it back.
    const fitted = await rect("canvas.preview");
    const { x: px, y: py } = { x: fitted.x + fitted.width / 2, y: fitted.y + fitted.height / 2 };
    const saved = await app.eval<string>(`JSON.stringify(window.jamcut.live.state.project.elements)`);
    await app.touch([{ from: [px - 30, py], to: [px - 90, py] }, { from: [px + 30, py], to: [px + 90, py] }]);
    await until("the preview zoom", async () => (await rect("canvas.preview")).width > fitted.width * 2);
    expect(await tooSmall()).toEqual([]);
    expect(await sideways()).toBe(0);
    await app.tap(".preview-fit");
    await until("the whole preview", async () => Math.abs((await rect("canvas.preview")).width - fitted.width) < 1);
    expect(await app.eval(`JSON.stringify(window.jamcut.live.state.project.elements)`)).toBe(saved);

    // Tap the transition on that cut, close its settings, and pull one end with a finger.
    const main = (await clips()).filter((c) => c.type === "video").sort((a, b) => a.start - b.start);
    await app.call("addTransition", { fromElementId: main[0].id, type: "dissolve", durationSeconds: 0.2 });
    await app.waitFor(`!!document.querySelector(".lane .tr")`);
    expect(await app.eval(`getComputedStyle(document.querySelector(".tr-end")).display`)).toBe("none");
    await app.tap(".lane .tr");
    await app.waitFor(`!!document.querySelector(".tr-end.on")`);
    await app.tap(".sheet-close");
    const end = await rect(".tr-end.r");
    await app.touch([{ from: [end.x + 25, end.y + 20], to: [end.x + 45, end.y + 20] }]);
    await until("the longer transition", () => app.eval<boolean>(`window.jamcut.live.state.project.transitions[0].durationSeconds > 0.25`));
    await app.call("undo");
    expect(await app.eval(`window.jamcut.live.state.project.transitions[0].durationSeconds`)).toBe(0.2);

    // Text, from the panel that rises over the timeline while the preview stays in view.
    await tool("Done");
    await tool("Text");
    await app.waitFor(`!!document.querySelector(".editor-library .text-style")`);
    const sheet = await rect(".editor-library");
    const preview = await rect(".stage");
    expect(preview.y + preview.height).toBeLessThanOrEqual(sheet.y + 1);
    expect(preview.height).toBeGreaterThan(250);
    const header = await rect(".sheet-header");
    await app.touch([{ from: [110, header.y + 22], to: [110, header.y - 128] }]);
    await until("the taller panel", async () => (await rect(".editor-library")).height > sheet.height + 100);
    await app.tap(".dock button", "Add title");
    await until("the title", async () => (await clips()).some((c) => c.type === "text"));
    // Dragging the panel down past its smallest size closes it.
    const top = await rect(".sheet-header");
    await app.touch([{ from: [110, top.y + 22], to: [110, 905] }]);
    await app.waitFor(`!document.querySelector(".editor.with-sheet")`);

    // A filter on the selected clip.
    const first = await app.box(".clip.clip-video");
    await app.touch([{ from: [first.x + 30, first.cy] }]);
    await until("the video selection", async () => (await app.eval<string>(`window.jamcut.live.state.project.elements[window.jamcut.live.state.appState.selection.elementIds[0]]?.type`)) === "video");
    await tool("Color");
    await app.tap(".panel-list button", "Filters");
    await app.tap(".editor-inspector .tile.preview:not(.active)");
    await until("the filter", () => app.eval<boolean>(`Object.values(window.jamcut.live.state.project.elements).some((e) => e.color?.filter)`));
    expect(await tooSmall()).toEqual([]);
    await app.tap(".sheet-close");

    // Export.
    await app.tap(".editor-export");
    await app.waitFor(`!!document.querySelector("dialog[open]")`);
    expect(await tooSmall()).toEqual([]);
    expect(await app.eval(`[...document.querySelectorAll("dialog[open] *")].every((e) => e.getBoundingClientRect().right <= innerWidth)`)).toBe(true);
    await app.tap("dialog[open] button.primary", "Export");
    const done = await app.waitFor<{ status: string; output: { path: string } }>(`window.jamcut.live.call("exportStatus").then((j) => ["done", "failed"].includes(j?.status) ? j : null)`, 90_000);
    expect(done.status).toBe("done");
    expect(fs.statSync(done.output.path).size).toBeGreaterThan(10_000);
    await app.capture(path.join(ws, "phone.png"));
    await app.eval(`document.querySelector("dialog[open]").close()`);
    // Nor does the progress of running jobs push the title bar over the edge.
    await app.eval(`window.jamcut.ui.set({ activeJobs: { a: { label: "Export", progress: 0.45, kind: "export" }, b: { label: "Proxies", progress: 0.1, kind: "proxies" } } }); 0`);
    await app.waitFor(`!!document.querySelector(".job-pill")`);
    expect(await sideways()).toBe(0);
    expect(await app.eval(`document.querySelector(".editor-export").getBoundingClientRect().right <= innerWidth`)).toBe(true);
    await app.eval(`window.jamcut.ui.set({ activeJobs: {} }); 0`);
  });

  it("scrolls, zooms and moves clips with fingers on an upright tablet (800×1280)", { timeout: 60_000 }, async () => {
    await app.screen(800, 1280, true);
    await app.waitFor(`!!document.querySelector(".phone-toolbar")`);
    expect(await sideways()).toBe(0);
    const text = async () => (await clips()).find((c) => c.type === "text")!;
    await app.call("setSelection", { elementIds: [] });
    await app.eval(`document.querySelector(".lanes").scrollLeft = 0`);

    // Two fingers apart zoom in, and change nothing else.
    const before = await clips();
    const wide = (await rect(".clip.clip-video")).width;
    const at = await app.box(".clip.clip-video");
    await app.touch([{ from: [200, at.cy], to: [170, at.cy] }, { from: [260, at.cy], to: [330, at.cy] }]);
    await until("the zoom", async () => (await rect(".clip.clip-video")).width > wide * 1.3);
    expect(await clips()).toEqual(before);

    // A quick swipe over a clip scrolls: it neither moves nor selects it.
    await app.call("addText", { text: "Far away", start: 30, duration: 1 });
    await app.call("setSelection", { elementIds: [] });
    const placed = await clips();
    await app.eval(`document.querySelector(".lanes").scrollLeft = 0`);
    const swipe = await app.box(".clip.clip-video");
    await app.touch([{ from: [300, swipe.cy], to: [120, swipe.cy] }]);
    await until("the scroll", () => app.eval<boolean>(`document.querySelector(".lanes").scrollLeft > 40`));
    expect(await clips()).toEqual(placed);
    expect(await selection()).toEqual([]);

    // Holding picks the clip up; letting go in place opens its menu.
    await app.eval(`document.querySelector(".lanes").scrollLeft = 0`);
    const from = (await text()).start;
    const title = await app.box(".clip.clip-text");
    await app.touch([{ from: [title.cx, title.cy], to: [title.cx + 90, title.cy] }], 600);
    await until("the move", async () => (await text()).start > from + 0.2);
    // Also when the page is busy through the hold, so its timer is late: the finger did wait.
    const again = (await text()).start;
    const late = await app.box(".clip.clip-text");
    const busy = new Promise((r) => setTimeout(r, 100)).then(() => app.eval(`(() => { for (const end = performance.now() + 900; performance.now() < end;); })()`));
    await app.touch([{ from: [late.cx, late.cy], to: [late.cx + 90, late.cy] }], 600);
    await busy;
    await until("the move on a busy page", async () => (await text()).start > again + 0.2);
    const moved = await app.box(".clip.clip-text");
    await app.touch([{ from: [moved.cx, moved.cy] }], 600);
    await app.waitFor(`!!document.querySelector(".clip-context-menu")`);
    await app.touch([{ from: [700, 300] }]);
    await app.waitFor(`!document.querySelector(".clip-context-menu")`);

    // Two clips become a group with taps: "Select more", the second clip, "Group". Holding one then moves both.
    await app.eval(`document.querySelector(".lanes").scrollLeft = 0`);
    const star = (await app.call<{ elementId: string }>("addSticker", { stickerId: "star", start: (await text()).start, duration: 1 })).elementId;
    await app.waitFor(`!!document.querySelector(".clip-sticker")`);
    const titleAt = await app.box(".clip.clip-text");
    await app.touch([{ from: [titleAt.cx, titleAt.cy] }]);
    await until("the title selected", async () => (await selection()).length === 1);
    await tool("Select more");
    const starAt = await app.box(".clip.clip-sticker");
    await app.touch([{ from: [starAt.cx, starAt.cy] }]);
    await until("both selected", async () => (await selection()).length === 2);
    await tool("Group");
    await until("the group", () => app.eval<boolean>(`!!window.jamcut.live.state.project.elements[${JSON.stringify(star)}].groupId`));
    const apart = async () => (await clips()).find((c) => c.id === star)!.start - (await text()).start;
    const [gap, start] = [await apart(), (await text()).start];
    await app.touch([{ from: [starAt.cx, starAt.cy], to: [starAt.cx + 80, starAt.cy] }], 600);
    await until("the group's move", async () => (await text()).start > start + 0.2);
    expect(await apart()).toBeCloseTo(gap);

    // A track's lock, mute and hide open from its button.
    await app.tap(".track-button", "Main");
    await app.tap(".clip-context-menu button", "Mute");
    await until("the mute", () => app.eval<boolean>(`window.jamcut.live.state.project.tracks.find((t) => t.kind === "main").muted`));
  });

  it("keeps the side panels, hover and resizing on a Googlebook (1280×800)", async () => {
    await app.screen(1280, 800, false);
    await app.waitFor(`!document.querySelector(".phone-toolbar") && !!document.querySelector(".tool-rail")`);
    expect(await app.eval(`[...document.querySelectorAll(".pane-resizer")].length`)).toBe(3);
    const [library, stage, inspector, timeline] = [await rect(".editor-library"), await rect(".stage"), await rect(".editor-inspector"), await rect(".timeline")];
    expect(library.x + library.width).toBeLessThanOrEqual(stage.x + 1);
    expect(stage.x + stage.width).toBeLessThanOrEqual(inspector.x + 1);
    expect(stage.y + stage.height).toBeLessThanOrEqual(timeline.y + 1);
    expect(await app.eval(`matchMedia("(hover: hover)").matches`)).toBe(true);
    expect(await app.eval(`[...document.querySelectorAll(".touch-trim")].every((e) => !e.offsetParent)`)).toBe(true);
    expect(await sideways()).toBe(0);

    // A mouse still picks a clip up at once.
    await app.call("setSelection", { elementIds: [] });
    await app.eval(`document.querySelector(".lanes").scrollLeft = 0`);
    const title = (await clips()).find((c) => c.type === "text")!;
    const { cx, cy } = await app.box(`.clip[data-id="${title.id}"]`);
    const mouse = (type: string, x: number, buttons: number) => app.cdp("Input.dispatchMouseEvent", { type, x, y: cy, button: "left", buttons, clickCount: 1 });
    await mouse("mousePressed", cx, 1);
    await mouse("mouseMoved", cx + 40, 1);
    await mouse("mouseMoved", cx + 80, 1);
    await mouse("mouseReleased", cx + 80, 0);
    await until("the move", async () => (await clips()).find((c) => c.id === title.id)!.start > title.start + 0.1);
  });
});
