/**
 * The page's end of the link to the Android app (`NativeBridge.java` explains the messages). The app
 * sends a message port to the editor's own origin once the page has loaded; in a plain browser none
 * ever comes, and `features()` is empty.
 */
const HELLO = "jamcut-native";

/** What the app can do for the page, with what each needs and answers. */
export interface NativeMethods {
  /** Opens Android's share sheet with a file from the workspace. */
  share: { params: { path: string }; result: true };
  /** Copies a file from the workspace to the device's Movies, Music, Pictures or Downloads; answers with the folder. */
  save: { params: { path: string }; result: string };
  /** Which test page got the link: one from the editor's origin, and one from another. */
  checkOrigins: { params: Record<string, never>; result: { editor: boolean; other: boolean } };
}
export type NativeFeature = keyof NativeMethods;

export interface NativeEvents {
  /** Files another app sent here; they are in the workspace's inbox already. */
  received: string[];
}

interface FromApp {
  id?: number;
  progress?: number;
  result?: unknown;
  error?: string;
  event?: keyof NativeEvents;
  data?: unknown;
}

interface Waiting {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  onProgress?: (value: number) => void;
}

type Port = Pick<MessagePort, "postMessage" | "close"> & { onmessage: ((e: MessageEvent) => void) | null };

export class NativeBridge {
  private port: Port | null = null;
  private seq = 0;
  private readonly waiting = new Map<number, Waiting>();
  private offered: readonly string[] = [];
  private listeners: { [E in keyof NativeEvents]?: (data: NativeEvents[E]) => void } = {};
  private early: FromApp[] = [];

  /** Wait for the app's port. A message from a page or a frame always names its window; the app's has none. */
  listen(target: Pick<Window, "addEventListener">) {
    target.addEventListener("message", (e) => {
      if (e.data === HELLO && !e.source && e.ports[0]) void this.attach(e.ports[0]);
    });
  }

  async attach(port: Port) {
    // The app offers a new port when it reloads the page's link; nothing will answer on the old one.
    this.port?.close();
    for (const w of this.waiting.values()) w.reject(new Error("The app was reloaded"));
    this.waiting.clear();
    this.port = port;
    port.onmessage = (e) => this.receive(JSON.parse(String(e.data)) as FromApp);
    this.offered = (await this.send("features", {}, {})) as string[];
  }

  features(): NativeFeature[] {
    return this.offered.filter((f): f is NativeFeature => f !== "checkOrigins");
  }

  request<M extends NativeFeature>(method: M, params: NativeMethods[M]["params"], opts: { onProgress?: (value: number) => void; signal?: AbortSignal } = {}): Promise<NativeMethods[M]["result"]> {
    if (!this.offered.includes(method)) return Promise.reject(new Error("This needs the JamCut app for Android"));
    return this.send(method, params, opts) as Promise<NativeMethods[M]["result"]>;
  }

  on<E extends keyof NativeEvents>(event: E, run: (data: NativeEvents[E]) => void) {
    this.listeners[event] = run as (typeof this.listeners)[E];
    const early = this.early.filter((m) => m.event === event);
    this.early = this.early.filter((m) => m.event !== event);
    for (const m of early) this.receive(m);
  }

  off(event: keyof NativeEvents) {
    delete this.listeners[event];
  }

  private send(method: string, params: object, opts: { onProgress?: (value: number) => void; signal?: AbortSignal }): Promise<unknown> {
    const port = this.port!;
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      // The app answers a cancelled request too, when it has stopped.
      const cancel = () => port.postMessage(JSON.stringify({ id, cancel: true }));
      const done = () => opts.signal?.removeEventListener("abort", cancel);
      this.waiting.set(id, { resolve: (v) => (done(), resolve(v)), reject: (e) => (done(), reject(e)), onProgress: opts.onProgress });
      port.postMessage(JSON.stringify({ id, method, params }));
      if (opts.signal?.aborted) cancel();
      else opts.signal?.addEventListener("abort", cancel);
    });
  }

  private receive(m: FromApp) {
    if (m.event) {
      const run = this.listeners[m.event] as ((data: unknown) => void) | undefined;
      if (run) run(m.data);
      else this.early.push(m);
      return;
    }
    const w = this.waiting.get(m.id ?? -1);
    if (!w) return;
    if (m.progress !== undefined) return w.onProgress?.(m.progress);
    this.waiting.delete(m.id!);
    if (m.error !== undefined) w.reject(new Error(m.error));
    else w.resolve(m.result);
  }
}

export const nativeBridge = new NativeBridge();
