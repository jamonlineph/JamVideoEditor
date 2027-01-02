import { useEffect, useRef, useState } from "react";
import { ipcRenderer } from "electron";
import { EditorIcon } from "./EditorIcon.js";
import { live, useLive, WEB } from "./live.js";
import { t } from "./i18n.js";

interface McpConnection {
  port: number;
  /** The fixed port; `port` differs when another program had it. */
  preferredPort?: number;
  token: string;
}

async function loadConnection(signal: AbortSignal): Promise<McpConnection> {
  if (!WEB) return ipcRenderer.invoke("ensure-engine");
  const response = await fetch("/web/mcp-connection", { method: "POST", signal });
  if (!response.ok) throw new Error("Connection settings unavailable");
  return response.json();
}

async function replaceToken(): Promise<void> {
  if (!WEB) return ipcRenderer.invoke("replace-token");
  const response = await fetch("/connection/token", { method: "POST" });
  if (!response.ok) throw new Error("Could not replace the token");
}

const json = (value: unknown) => JSON.stringify(value, null, 2);

/** What each client needs, in the format of its own configuration. */
const CLIENTS: { id: string; name: string; setup: (url: string, auth: string) => string }[] = [
  { id: "claude", name: "Claude Code", setup: (url, auth) => `claude mcp add --transport http --scope user jamcut ${url} --header "Authorization: ${auth}"` },
  { id: "codex", name: "Codex", setup: (url, auth) => `[mcp_servers.jamcut]\nurl = "${url}"\nhttp_headers = { Authorization = "${auth}" }` },
  { id: "cursor", name: "Cursor", setup: (url, auth) => json({ mcpServers: { jamcut: { url, headers: { Authorization: auth } } } }) },
  { id: "antigravity", name: "Antigravity", setup: (url, auth) => json({ mcpServers: { jamcut: { serverUrl: url, headers: { Authorization: auth } } } }) },
];

function Steps({ id }: { id: string }) {
  if (id === "claude") return <>{t("Run this command once in a terminal. If jamcut is already set up there, first run")} <code>claude mcp remove --scope user jamcut</code>.</>;
  if (id === "codex") return <>{t("Add this to the file below, replacing any earlier jamcut entry, then restart Codex.")} <code>~/.codex/config.toml</code></>;
  if (id === "cursor") return <>{t("Add the jamcut entry under mcpServers in the file below.")} <code>~/.cursor/mcp.json</code></>;
  return <>{t("Open")} <strong>{t("MCP Servers → Manage MCP Servers → View raw config")}</strong>{t(". Paste the")} <code>jamcut</code> {t("entry under")} <code>mcpServers</code> {t("and refresh the server list.")}</>;
}

export function McpConnectionDialog({ onClose }: { onClose: () => void }) {
  const { connected } = useLive();
  const dialog = useRef<HTMLDialogElement>(null);
  const configField = useRef<HTMLTextAreaElement>(null);
  const urlField = useRef<HTMLInputElement>(null);
  const adbField = useRef<HTMLInputElement>(null);
  const [connection, setConnection] = useState<McpConnection>();
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [status, setStatus] = useState("");
  const [clientId, setClientId] = useState("claude");
  const [replacing, setReplacing] = useState<"ask" | "busy">();
  const android = WEB && window.__jamcut?.android === true;

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    setConnection(undefined);
    setShowToken(false);
    setFailed(false);
    if (!connected) return;
    const request = new AbortController();
    void loadConnection(request.signal).then((value) => {
      if (!request.signal.aborted) setConnection(value);
    }).catch(() => {
      if (!request.signal.aborted) setFailed(true);
    });
    return () => request.abort();
  }, [attempt, connected]);

  const url = connection ? `http://127.0.0.1:${connection.port}/mcp` : "";
  const client = CLIENTS.find((c) => c.id === clientId)!;
  const config = connection ? client.setup(url, `Bearer ${connection.token}`) : "";
  const displayed = connection && !showToken ? client.setup(url, "Bearer ••••••••") : config;
  const moved = connection?.preferredPort && connection.preferredPort !== connection.port ? connection.preferredPort : undefined;
  const adb = connection ? `adb forward tcp:${connection.port} tcp:${connection.port}` : "";

  async function newToken() {
    setReplacing("busy");
    try {
      const before = live.connections;
      await replaceToken();
      // The engine answers first and disconnects this window after. Until it is back, a press anywhere would be lost.
      await live.reconnected(before);
      setStatus(t("The token was replaced. Copy the setup again into each AI tool you use."));
      setAttempt((value) => value + 1);
    } catch {
      setStatus(t("Couldn’t replace the token. Try again."));
    }
    setReplacing(undefined);
  }

  async function copy(value: string, label: string, field: HTMLInputElement | HTMLTextAreaElement | null) {
    try {
      if (WEB) await navigator.clipboard.writeText(value);
      else await ipcRenderer.invoke("copy-text", value);
      setStatus(`${label} copied.`);
    } catch {
      // Some Android WebViews only support copying a selection in the active dialog.
      const source = document.activeElement as HTMLElement | null;
      const temp = document.createElement("textarea");
      temp.value = value;
      temp.readOnly = true;
      temp.style.cssText = "position:absolute;opacity:0;inset:0;width:1px;height:1px";
      dialog.current?.append(temp);
      temp.select();
      let copied = false;
      try { copied = document.execCommand("copy"); } catch { /* offer manual copy */ }
      temp.remove();
      if (copied) {
        source?.focus();
        setStatus(`${label} copied.`);
      } else {
        if (field === configField.current && field) {
          setShowToken(true);
          requestAnimationFrame(() => { field.focus(); field.select(); });
        } else {
          field?.focus();
          field?.select();
        }
        setStatus(`${label} selected. Use your device’s Copy command.`);
      }
    }
  }

  return (
    <dialog ref={dialog} className="dialog mcp-dialog" onClose={onClose} aria-labelledby="mcp-title">
      <div className="dialog-heading">
        <div className="mcp-symbol"><EditorIcon name="plug" /></div>
        <div>
          <h3 id="mcp-title">{t("MCP settings")}</h3>
          <span className="muted small">Streamable HTTP · {connected ? "Engine online" : "Reconnecting"}</span>
        </div>
        <button className="icon ghost" autoFocus aria-label={t("Close MCP settings")} onClick={() => dialog.current?.close()}><EditorIcon name="close" /></button>
      </div>

      {connection && <>
        {moved && <p className="mcp-moved" role="alert">{t("Another program is using port {preferred}, so JamCut is on port {port} this time. AI tools set up earlier can’t connect until you close that program and restart JamCut.", { preferred: moved, port: connection.port })}</p>}
        <label className="setup-field" htmlFor="mcp-url">{t("Server URL")}</label>
        <div className="mcp-copy-row">
          <input id="mcp-url" ref={urlField} readOnly value={url} />
          <button onClick={() => void copy(url, "URL", urlField.current)}><EditorIcon name="copy" />{t("Copy URL")}</button>
        </div>
        <div className="segmented mcp-clients" role="group" aria-label={t("AI tool")}>
          {CLIENTS.map((c) => <button key={c.id} className={c.id === clientId ? "on" : ""} aria-pressed={c.id === clientId} onClick={() => { setClientId(c.id); setStatus(""); }}>{c.name}</button>)}
        </div>
        <p className="mcp-instructions"><Steps id={clientId} /></p>
        <textarea className="mcp-config" ref={configField} aria-label={t("Setup for {client}", { client: client.name })} readOnly value={displayed} wrap={clientId === "claude" ? "soft" : "off"} rows={clientId === "claude" || clientId === "codex" ? 4 : 9} />
        <div className="mcp-config-actions">
          <button className="primary" onClick={() => void copy(config, "Setup", configField.current)}><EditorIcon name="copy" />{t("Copy setup")}</button>
          <button aria-pressed={showToken} onClick={() => { setShowToken((shown) => !shown); setStatus(""); }}><EditorIcon name={showToken ? "eyeOff" : "eye"} />{showToken ? t("Hide token") : t("Show token")}</button>
          {!replacing && <button onClick={() => { setReplacing("ask"); setStatus(""); }}>{t("New token")}</button>}
        </div>
        {replacing && <div className="mcp-replace" role="group" aria-label={t("New token")}>
          <span>{t("Every AI tool you set up stops working until you copy the setup into it again.")}</span>
          <button className="danger" disabled={replacing === "busy"} onClick={() => void newToken()}>{t("Replace token")}</button>
          <button disabled={replacing === "busy"} onClick={() => setReplacing(undefined)}>{t("Cancel")}</button>
        </div>}
        <p className="muted small">{t("You only do this once: the address and the token stay the same when JamCut restarts. The setup includes the private token, so don’t share it. Keep JamCut open while an AI tool uses it.")}</p>
        {android && <details className="mcp-forward">
          <summary>{t("AI tool outside Android (Linux environment or computer)")}</summary>
          <p className="muted small">{t("With ADB connected to Android, run this command where the AI tool runs, before connecting.")}</p>
          <div className="mcp-copy-row">
            <input ref={adbField} aria-label={t("ADB port forwarding command")} readOnly value={adb} />
            <button onClick={() => void copy(adb, "ADB command", adbField.current)}>{t("Copy command")}</button>
          </div>
        </details>}
      </>}

      {!connection && <div className="mcp-unavailable" role="status">
        <span>{!connected ? "Waiting for the engine to reconnect…" : failed ? "Couldn’t load connection settings." : "Loading connection settings…"}</span>
        {connected && failed && <button onClick={() => setAttempt((value) => value + 1)}>{t("Retry")}</button>}
      </div>}
      <div className="mcp-copy-status small" role="status">{status}</div>
    </dialog>
  );
}
