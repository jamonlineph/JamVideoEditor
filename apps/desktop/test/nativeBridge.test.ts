import { describe, expect, it } from "vitest";
import { NativeBridge } from "../src/web/nativeBridge.js";

/** Stands in for the Android app: keeps what the page sent, and answers on demand. */
function app() {
  const sent: Record<string, unknown>[] = [];
  const port = {
    closed: false,
    onmessage: null as ((e: MessageEvent) => void) | null,
    postMessage: (text: string) => void sent.push(JSON.parse(text)),
    close() {
      this.closed = true;
    },
  };
  const answer = (message: object) => port.onmessage!({ data: JSON.stringify(message) } as MessageEvent);
  return { port, sent, answer };
}

async function connected(features = ["share", "save", "checkOrigins"]) {
  const bridge = new NativeBridge();
  const android = app();
  const ready = bridge.attach(android.port);
  expect(android.sent).toEqual([{ id: 1, method: "features", params: {} }]);
  android.answer({ id: 1, result: features });
  await ready;
  return { bridge, android };
}

describe("link to the Android app", () => {
  it("offers nothing until the app connects, and takes a port only from the app", async () => {
    const bridge = new NativeBridge();
    expect(bridge.features()).toEqual([]);
    await expect(bridge.request("share", { path: "/a.mp4" })).rejects.toThrow("Android");

    let heard!: (e: unknown) => void;
    bridge.listen({ addEventListener: (_type: string, run: unknown) => void (heard = run as typeof heard) } as unknown as Window);
    const { port, sent } = app();
    heard({ data: "jamcut-native", source: {}, ports: [port] }); // a page or frame
    heard({ data: "something else", source: null, ports: [port] });
    heard({ data: "jamcut-native", source: null, ports: [] });
    expect(sent).toEqual([]);
    heard({ data: "jamcut-native", source: null, ports: [port] });
    expect(sent).toHaveLength(1);
  });

  it("matches answers to requests, in any order", async () => {
    const { bridge, android } = await connected();
    expect(bridge.features()).toEqual(["share", "save"]);
    const share = bridge.request("share", { path: "/a.mp4" });
    const seen: number[] = [];
    const save = bridge.request("save", { path: "/b.mp4" }, { onProgress: (v) => seen.push(v) });
    expect(android.sent.slice(1)).toEqual([{ id: 2, method: "share", params: { path: "/a.mp4" } }, { id: 3, method: "save", params: { path: "/b.mp4" } }]);
    android.answer({ id: 3, progress: 0.5 });
    android.answer({ id: 3, result: "Movies" });
    android.answer({ id: 2, error: "No app can open this" });
    expect(await save).toBe("Movies");
    await expect(share).rejects.toThrow("No app can open this");
    expect(seen).toEqual([0.5]);
  });

  it("cancels a request, and gives up on all of them when the app reloads", async () => {
    const { bridge, android } = await connected();
    const stop = new AbortController();
    const save = bridge.request("save", { path: "/b.mp4" }, { signal: stop.signal });
    stop.abort();
    expect(android.sent.at(-1)).toEqual({ id: 2, cancel: true });
    android.answer({ id: 2, error: "Cancelled" });
    await expect(save).rejects.toThrow("Cancelled");

    const share = bridge.request("share", { path: "/a.mp4" });
    const next = app();
    void bridge.attach(next.port);
    await expect(share).rejects.toThrow("reloaded");
    expect(android.port.closed).toBe(true);
  });

  it("keeps files that arrive before the page listens", async () => {
    const { bridge, android } = await connected();
    android.answer({ event: "received", data: ["/inbox/a.mp4"] });
    const got: string[][] = [];
    bridge.on("received", (paths) => got.push(paths));
    android.answer({ event: "received", data: ["/inbox/b.mp4"] });
    expect(got).toEqual([["/inbox/a.mp4"], ["/inbox/b.mp4"]]);
  });
});
