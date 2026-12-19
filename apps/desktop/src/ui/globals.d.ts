/** Set by the build: true in the browser bundle, false in the desktop app's. */
declare const __JAMCUT_WEB__: boolean;

interface Window {
  __jamcut?: { workspace?: string; android?: boolean };
  /** Set by a shell that bundles the browser build (apps/tauri): where the engine is. */
  __jamcutEngine?: { url: string; token: string };
}
