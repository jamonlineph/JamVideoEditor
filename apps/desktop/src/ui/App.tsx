import { useEffect, useState } from "react";
import { SettingsDialog, type SettingsSection } from "./SettingsDialog.js";
import { Home, Logo } from "./Home.js";
import { Editor } from "./Editor.js";
import { live, useLive } from "./live.js";
import { deviceRequest } from "./device.js";
import { recorder } from "./recorder.js";
import { ipcRenderer } from "electron";
import { t } from "./i18n.js";

export function App() {
  const s = useLive();
  const [settings, setSettings] = useState<SettingsSection | null>(null);
  const [navigation, setNavigation] = useState<{ projectId: string | null; home: boolean } | null>(null);
  const screen = s.appState?.screen;
  const projectId = s.appState?.openProjectId ?? null;
  useEffect(() => {
    if (!screen || screen === "loading") return;
    // Start in the project library even when the engine has restored a project for MCP clients.
    setNavigation((current) => current?.projectId === projectId ? current : { projectId, home: !current || !projectId });
  }, [screen, projectId]);
  useEffect(() => {
    const onMenu = (_e: unknown, action: string) => {
      if (action === "newProject") void live.run("newProject", {});
      if (action === "closeProject") void live.run("closeProject");
      if (action === "mcpSettings") setSettings("automation");
      if (action === "shortcuts") setSettings("shortcuts");
      window.dispatchEvent(new CustomEvent("menu", { detail: action }));
    };
    ipcRenderer.on("menu", onMenu);
    live.onUi(async (command, args) => {
      if (command === "startRecording") {
        const activeProject = live.state.project;
        if (!activeProject) throw new Error("Open a project before recording");
        setNavigation({ projectId: activeProject.id, home: false });
        return recorder.start(args as { start?: number; preRollSeconds?: number });
      }
      if (command === "stopRecording") return recorder.stop();
      const answer = await deviceRequest(command, args);
      if (answer !== undefined) return answer;
      throw new Error(`Unknown request ${command}`);
    });
    // Files another app sent to this one (Android's Share and Open with). They are in the inbox already.
    const onReceived = (_e: unknown, paths: string[]) => {
      const project = live.state.project;
      if (!project) return live.toast("info", t("Added to your Inbox"));
      void live.run("importToMediaPanel", { paths }).then((r) => r && live.toast("info", t("Added to {name}", { name: project.name })));
    };
    ipcRenderer.on("received-files", onReceived);
    return () => {
      ipcRenderer.off("received-files", onReceived);
      ipcRenderer.off("menu", onMenu);
    };
  }, []);
  const showEditor = screen === "editor" && s.project && s.project.id === projectId && navigation && !navigation.home;
  return (
    <>
      {!s.appState ? <Splash connected={s.connected} /> : showEditor ? (
        <Editor key={projectId} onHome={() => setNavigation({ projectId, home: true })} onOpenSettings={setSettings} />
      ) : (
        <Home onOpenProject={() => setNavigation({ projectId: live.state.appState?.openProjectId ?? null, home: false })}
          onOpenSettings={setSettings} />
      )}
      {settings && <SettingsDialog section={settings} onSection={setSettings} onClose={() => setSettings(null)} />}
      <div className="toasts">
        {s.toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`}>
            {t.text}
          </div>
        ))}
      </div>
    </>
  );
}

function Splash({ connected }: { connected: boolean }) {
  return (
    <div style={{ height: "100%", display: "grid", placeItems: "center" }}>
      <div style={{ textAlign: "center" }}>
        <div className="brand" style={{ fontSize: 28 }}>
          <Logo size={34} />
          <span>{t("JamCut Studio")}</span>
        </div>
        <div className="muted" style={{ marginTop: 8 }}>
          {connected ? t("Loading…") : t("Connecting to the engine…")}
        </div>
      </div>
    </div>
  );
}
