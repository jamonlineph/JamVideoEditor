import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { isInitializeRequest } from "@modelcontextprotocol/sdk/types.js";
import { WebSocketServer, type WebSocket } from "ws";
import { attachRenderPage, type AppState, type ChangeEvent, type EngineHost } from "@jamcut/engine";
import { createMcpServer, runTool } from "./server.js";
import { allTools, VERSION } from "./registry.js";
import { createWeb, LEGACY_WEB_COOKIE, WEB_COOKIE, webCookie } from "./web.js";

export interface EngineInfo {
  pid: number;
  port: number;
  /** The port it was meant to use; differs from `port` when another program had it. */
  preferredPort: number;
  token: string;
  startedAt: number;
  version: string;
}

export interface HttpServerHandle {
  port: number;
  /** The current token (see POST /connection/token). */
  readonly token: string;
  close(): Promise<void>;
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Write a file only its owner can read, also when it was there before with other permissions. */
function writePrivate(file: string, text: string) {
  fs.writeFileSync(file, text, { mode: 0o600 });
  fs.chmodSync(file, 0o600);
}

// Named for browser mode, which had a lasting token first; keeping the name keeps those browsers signed in.
const tokenFile = (workspace: string) => path.join(workspace, ".web-token");

function newToken(workspace: string): string {
  const token = randomBytes(24).toString("hex");
  writePrivate(tokenFile(workspace), token + "\n");
  return token;
}

/** The workspace's token, made on first use. It lasts across restarts, so clients are set up once. */
export function workspaceToken(workspace: string): string {
  const file = tokenFile(workspace);
  try {
    const saved = fs.readFileSync(file, "utf8").trim();
    if (/^[0-9a-f]{32,}$/.test(saved)) {
      fs.chmodSync(file, 0o600);
      return saved;
    }
  } catch {
    /* first run */
  }
  return newToken(workspace);
}

/** /live closes with this code when the token is replaced; the app's own page then signs in again. */
export const TOKEN_REPLACED = 4001;

export function readEngineInfo(file: string): EngineInfo | undefined {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return undefined;
  }
}

/**
 * Loopback HTTP server: Streamable HTTP MCP at /mcp, live patch stream + UI command bridge at /live (WebSocket),
 * unauthenticated /health. Requires a bearer token and rejects foreign Host/Origin headers (DNS rebinding).
 */
export async function startHttpServer(host: EngineHost, opts: { port?: number; preferredPort?: number; token?: string; writeEngineFile?: boolean; web?: { root: string; ffmpeg: string } } = {}): Promise<HttpServerHandle> {
  let token = opts.token ?? workspaceToken(host.paths.root);
  const transports = new Map<string, StreamableHTTPServerTransport>();
  let port = opts.port ?? 0;

  const allowedHosts = () => [`127.0.0.1:${port}`, `localhost:${port}`, `[::1]:${port}`];
  const allowedOrigins = () => [`http://127.0.0.1:${port}`, `http://localhost:${port}`];

  // The desktop app's page is a local file (Origin "file://"); it may open /live, still with the token.
  const webMode = !!opts.web;
  // Browser mode is reached through a forwarded port (a Googlebook's Linux Terminal, an SSH tunnel), so
  // the port in the Host header may differ from ours. The name must still be this machine's loopback,
  // which is what stops DNS rebinding.
  const hostOk = (hostHeader: string) => allowedHosts().includes(hostHeader) || (webMode && /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(hostHeader));
  // The cookie and header were named openedits_* before the rename; both names are accepted.
  const cookieToken = (req: http.IncomingMessage) => {
    for (const name of [WEB_COOKIE, LEGACY_WEB_COOKIE]) {
      const v = new RegExp(`(?:^|;\\s*)${name}=([^;]+)`).exec(req.headers.cookie ?? "")?.[1];
      if (v) return v;
    }
    return undefined;
  };
  const authorized = (req: http.IncomingMessage, url: URL, o: { allowFileOrigin?: boolean } = {}): boolean => {
    const hostHeader = req.headers.host ?? "";
    if (!hostOk(hostHeader)) return false;
    const origin = req.headers.origin;
    // In browser mode the page's own origin is allowed: the address it was loaded from, port included.
    if (origin && !allowedOrigins().includes(origin) && !(o.allowFileOrigin && origin === "file://") && !(webMode && origin === `http://${hostHeader}`)) return false;
    // Another site on this machine (a different port) must not ride on the browser's cookie.
    const site = req.headers["sec-fetch-site"];
    if (site && site !== "same-origin" && site !== "none") return false;
    const auth = req.headers.authorization;
    const supplied = auth?.startsWith("Bearer ") ? auth.slice(7) : ((req.headers["x-jamcut-token"] ?? req.headers["x-openedits-token"]) as string | undefined) ?? url.searchParams.get("token") ?? (webMode ? cookieToken(req) : undefined) ?? "";
    return safeEqual(supplied, token);
  };
  const web = opts.web ? createWeb({ ...opts.web, workspace: host.paths.root, token: () => token, preferredPort: () => opts.preferredPort ?? port, authorized }) : null;

  const readBody = (req: http.IncomingMessage) =>
    new Promise<unknown>((resolve, reject) => {
      const chunks: Buffer[] = [];
      let size = 0;
      req.on("data", (c: Buffer) => {
        size += c.length;
        if (size > 32 * 1024 * 1024) {
          reject(new Error("Request body too large"));
          req.destroy();
        } else chunks.push(c);
      });
      req.on("end", () => {
        if (!chunks.length) return resolve(undefined);
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
        } catch (e) {
          reject(e);
        }
      });
      req.on("error", reject);
    });

  const sendJson = (res: http.ServerResponse, status: number, body: unknown) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(body));
  };

  const startedAt = Date.now();
  const writeInfo = () => {
    if (!(opts.writeEngineFile ?? true)) return;
    const info: EngineInfo = { pid: process.pid, port, preferredPort: opts.preferredPort ?? port, token, startedAt, version: VERSION };
    writePrivate(host.paths.engineFile, JSON.stringify(info, null, 2) + "\n");
  };
  /** Lock out everyone who has the old token. The compositor page stays, so a running export is not lost. */
  const replaceToken = () => {
    token = newToken(host.paths.root);
    writeInfo();
    for (const t of transports.values()) void t.close().catch(() => {});
    transports.clear();
    return () => {
      for (const c of wss.clients) {
        c.removeAllListeners("message");
        c.close(TOKEN_REPLACED, "token replaced");
      }
    };
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    try {
      if (url.pathname === "/health" && req.method === "GET") {
        if (!hostOk(req.headers.host ?? "")) return sendJson(res, 403, { error: "forbidden host" });
        return sendJson(res, 200, { ok: true, name: "jamcut", version: VERSION, pid: process.pid });
      }
      if (url.pathname === "/connection/token") {
        if (!authorized(req, url)) return sendJson(res, 401, { error: "unauthorized" });
        if (req.method !== "POST") return sendJson(res, 405, { error: "method not allowed" });
        const disconnect = replaceToken();
        // After the answer, so a browser has the new cookie before it reconnects.
        res.on("close", disconnect);
        if (webMode) res.setHeader("set-cookie", webCookie(token));
        res.setHeader("cache-control", "no-store");
        return sendJson(res, 200, { ok: true });
      }
      if (web && url.pathname !== "/mcp" && hostOk(req.headers.host ?? "") && (await web.handle(req, res, url))) return;
      if (url.pathname !== "/mcp") return sendJson(res, 404, { error: "not found" });
      if (!authorized(req, url)) return sendJson(res, 401, { jsonrpc: "2.0", error: { code: -32001, message: "Unauthorized" }, id: null });

      const sessionId = req.headers["mcp-session-id"] as string | undefined;
      if (req.method === "POST") {
        const body = await readBody(req);
        let transport = sessionId ? transports.get(sessionId) : undefined;
        if (!transport) {
          // 404 makes a client start a new session by itself, which is what it needs after the app restarts.
          if (sessionId) return sendJson(res, 404, { jsonrpc: "2.0", error: { code: -32001, message: "Session not found" }, id: null });
          if (!isInitializeRequest(body)) return sendJson(res, 400, { jsonrpc: "2.0", error: { code: -32000, message: "Bad Request: missing session" }, id: null });
          const t = new StreamableHTTPServerTransport({
            sessionIdGenerator: () => randomUUID(),
            onsessioninitialized: (id) => {
              transports.set(id, t);
            },
            enableDnsRebindingProtection: true,
            allowedHosts: allowedHosts(),
            allowedOrigins: allowedOrigins(),
          });
          t.onclose = () => {
            if (t.sessionId) transports.delete(t.sessionId);
          };
          await createMcpServer(host).connect(t);
          transport = t;
        }
        await transport.handleRequest(req, res, body);
        return;
      }
      if (req.method === "GET" || req.method === "DELETE") {
        const transport = sessionId ? transports.get(sessionId) : undefined;
        if (!transport) return sendJson(res, sessionId ? 404 : 400, { error: "unknown session" });
        await transport.handleRequest(req, res);
        return;
      }
      sendJson(res, 405, { error: "method not allowed" });
    } catch (e) {
      if (!res.headersSent) sendJson(res, 500, { jsonrpc: "2.0", error: { code: -32603, message: (e as Error).message }, id: null });
    }
  });

  // ---- /live: state patches out, tool calls in (the desktop UI uses the same tool handlers as agents).
  const wss = new WebSocketServer({ noServer: true });
  const renderWss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 64 * 1024 * 1024 });
  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    if (web?.upgrade(req, socket, head, url)) return;
    // Browser mode: the compositor page (a WebView on Android, see JAMCUT_RENDER_HOST=web) connects here.
    if (web && url.pathname === "/web/render-host") {
      if (!authorized(req, url)) {
        socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
        socket.destroy();
        return;
      }
      renderWss.handleUpgrade(req, socket, head, (ws) => {
        const link = attachRenderPage({
          send: (text, cb) => ws.send(text, cb),
          close: () => ws.close(),
          get open() {
            return ws.readyState === ws.OPEN;
          },
        });
        ws.on("message", (data) => {
          try {
            link.message(JSON.parse(String(data)));
          } catch {
            /* not JSON: ignore */
          }
        });
        ws.on("error", () => ws.terminate());
        ws.on("close", () => link.closed());
      });
      return;
    }
    if (url.pathname !== "/live" || !authorized(req, url, { allowFileOrigin: true })) {
      socket.write("HTTP/1.1 401 Unauthorized\r\n\r\n");
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
  });
  const tools = new Map(allTools().map((t) => [t.name, t]));
  wss.on("connection", (ws: WebSocket) => {
    const send = (msg: unknown) => {
      if (ws.readyState !== ws.OPEN) return;
      let text: string;
      try {
        text = JSON.stringify(msg);
      } catch (e) {
        // A result that cannot be serialized fails that one call, not the engine.
        const id = (msg as { id?: unknown })?.id;
        text = JSON.stringify({ type: "result", id, ok: false, error: { code: "INTERNAL", message: `Could not serialize the result: ${(e as Error).message}` } });
      }
      ws.send(text);
    };
    ws.on("error", () => ws.terminate());
    const historySummary = () => {
      if (!host.isOpen) return { canUndo: false, canRedo: false, undoLabel: null as string | null, redoLabel: null as string | null };
      const h = host.session.history();
      return {
        canUndo: h.undo.length > 0,
        canRedo: h.redo.length > 0,
        undoLabel: h.undo.length ? h.undo[h.undo.length - 1].label : null,
        redoLabel: h.redo.length ? h.redo[h.redo.length - 1].label : null,
      };
    };
    send({ type: "hello", version: VERSION, appState: host.appState, history: historySummary(), project: host.isOpen ? { id: host.projectId, version: host.session.version, state: host.project } : null });
    const onChange = (e: ChangeEvent) => send({ type: "change", ...e, history: historySummary(), ...(e.kind === "open" && host.isOpen ? { state: host.project } : {}) });
    const onApp = (s: AppState) => send({ type: "appState", appState: s });
    host.on("change", onChange);
    host.on("appState", onApp);
    let detachUi: (() => void) | null = null;
    ws.on("close", () => {
      host.off("change", onChange);
      host.off("appState", onApp);
      detachUi?.();
    });
    ws.on("message", async (data) => {
      let msg: { type?: string; id?: unknown; tool?: string; args?: unknown; role?: string; ok?: boolean; result?: unknown; error?: unknown };
      try {
        msg = JSON.parse(String(data));
      } catch {
        return send({ type: "error", message: "invalid JSON" });
      }
      if (msg.type === "register" && msg.role === "ui") {
        detachUi ??= host.attachUi((req) => send({ type: "uiRequest", ...req }));
        return;
      }
      if (msg.type === "uiResponse") {
        host.resolveUi(Number(msg.id), !!msg.ok, msg.ok ? msg.result : msg.error);
        return;
      }
      if (msg.type !== "call" || !msg.tool) return send({ type: "error", id: msg.id, message: "expected {type:'call', id, tool, args}" });
      const tool = tools.get(msg.tool);
      if (!tool) return send({ type: "result", id: msg.id, ok: false, error: { code: "INVALID_ARGUMENT", message: `Unknown tool ${msg.tool}` } });
      try {
        const r = await runTool(tool, msg.args, { host, source: "ui" });
        send({ type: "result", id: msg.id, ...r });
      } catch (e) {
        send({ type: "result", id: msg.id, ok: false, error: { code: "INTERNAL", message: (e as Error)?.message ?? String(e) } });
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      server.off("error", reject);
      resolve();
    });
  });
  port = (server.address() as { port: number }).port;

  writeInfo();

  return {
    port,
    get token() {
      return token;
    },
    close: async () => {
      for (const t of transports.values()) await t.close().catch(() => {});
      transports.clear();
      for (const c of wss.clients) c.terminate();
      wss.close();
      for (const c of renderWss.clients) c.terminate();
      renderWss.close();
      web?.close();
      await new Promise<void>((r) => server.close(() => r()));
      server.closeAllConnections?.();
      const cur = readEngineInfo(host.paths.engineFile);
      if (cur && cur.pid === process.pid && cur.port === port) fs.rmSync(host.paths.engineFile, { force: true });
    },
  };
}

/** Find a live engine for this workspace (lockfile + /health). */
export async function findRunningEngine(engineFile: string): Promise<EngineInfo | undefined> {
  const info = readEngineInfo(engineFile);
  if (!info) return undefined;
  if (info.pid === process.pid) return undefined;
  try {
    process.kill(info.pid, 0);
  } catch {
    return undefined;
  }
  try {
    const res = await fetch(`http://127.0.0.1:${info.port}/health`, { signal: AbortSignal.timeout(1500) });
    const body = (await res.json()) as { name?: string; pid?: number };
    if (body.name === "jamcut" && body.pid === info.pid) return info;
  } catch {
    /* not reachable */
  }
  return undefined;
}
