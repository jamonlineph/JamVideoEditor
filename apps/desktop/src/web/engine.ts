// Where the browser build finds the engine.
//
// Browser mode (`jamcut serve --web`): the engine serves this page, so requests are relative to the
// page and the sign-in cookie carries the token.
//
// A shell that bundles the page instead (the Tauri app, R0.2 in docs/RUST-PLAN.md) sets
// window.__jamcutEngine = { url, token } before the page loads. Requests then go to that address
// with the token in the query: WebSockets, <img> and <audio> cannot send headers, and one way for
// everything keeps this small. The engine must list the shell's origin (`--allow-origin`).
const shell = typeof window === "undefined" ? undefined : window.__jamcutEngine;
const base = shell ? shell.url.replace(/\/+$/, "") : "";

/** True when the page was bundled by a shell rather than served by the engine. */
export const BUNDLED = !!shell;

/** An engine path ("/web/fs", "/web/file?path=…") as a URL this page can use. */
export function engineUrl(path: string): string {
  if (!shell) return path;
  return `${base}${path}${path.includes("?") ? "&" : "?"}token=${encodeURIComponent(shell.token)}`;
}

/** The same for a WebSocket ("/live", "/web/spawn"). */
export function engineSocketUrl(path: string): string {
  if (shell) return engineUrl(path).replace(/^http/, "ws");
  return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}${path}`;
}
