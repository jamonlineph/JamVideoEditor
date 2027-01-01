import { ipcRenderer } from "electron";
import { useEffect, useState } from "react";
import { live, WEB } from "./live.js";

/** What the Android app can do for the editor (`web/nativeBridge.ts`). Empty in the desktop app and in a plain browser. */
export async function deviceFeatures(): Promise<string[]> {
  return WEB ? ((await ipcRenderer.invoke("native-features")) as string[]) : [];
}

/** The same, kept up to date: the app connects a moment after the page has loaded. */
export function useDeviceFeatures(): string[] {
  const [features, setFeatures] = useState<string[]>([]);
  useEffect(() => {
    if (!WEB) return;
    let alive = true;
    const show = (f: string[]) => alive && setFeatures(f);
    void deviceFeatures().then(show);
    // The link may come up after this component does.
    const again = setInterval(() => void deviceFeatures().then((f) => f.length && (show(f), clearInterval(again))), 1000);
    return () => {
      alive = false;
      clearInterval(again);
    };
  }, []);
  return features;
}

/** Answers the engine's requests (from agents) that only this device can carry out; undefined when the command is not one of them. */
export async function deviceRequest(command: string, args: Record<string, unknown>): Promise<unknown> {
  if (command === "deviceFeatures") return { device: WEB ? (window.__jamcut?.android ? "android" : "browser") : "desktop", features: await deviceFeatures() };
  const method = { shareFile: "share", saveToDevice: "save", checkDeviceLink: "checkOrigins" }[command];
  if (!method) return undefined;
  if (!WEB) throw new Error("This needs the JamCut app for Android");
  return { result: await ipcRenderer.invoke("native", { method, params: args }) };
}

export const shareFile = (path: string) => live.run("shareFile", { path });
