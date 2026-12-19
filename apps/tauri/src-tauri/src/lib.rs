//! JamCut Studio's Tauri 2 shell, spike R0.2 in docs/RUST-PLAN.md.
//!
//! The window shows today's React UI (the browser build, bundled in the app) and the UI talks to the
//! current TypeScript engine over HTTP and WebSocket on loopback, as browser mode does. The engine
//! has to allow this app's origin: `jamcut serve --web --allow-origin tauri://localhost,http://tauri.localhost`.
//! Later phases swap that connection for Tauri IPC to the Rust engine in the same process.
//!
//! Spike R0.3 adds the native preview: video drawn with `wgpu` under the transparent webview
//! (`preview`), checked by a page of its own (`web/preview.html`).

mod preview;

use serde::Serialize;
use tauri::{AppHandle, WebviewUrl, WebviewWindowBuilder};

/// Where the engine is, when the environment says so (desktop). Phones get no environment: their
/// builds stage the address in the frontend instead (apps/tauri/stage.mjs).
#[derive(Serialize)]
struct EngineAddress {
    url: String,
    token: String,
    smoke: bool,
}

fn engine_from_env() -> Option<EngineAddress> {
    let url = std::env::var("JAMCUT_ENGINE_URL").ok().filter(|u| !u.is_empty())?;
    Some(EngineAddress {
        url,
        token: std::env::var("JAMCUT_ENGINE_TOKEN").unwrap_or_default(),
        smoke: std::env::var("JAMCUT_SMOKE").is_ok_and(|v| v == "1"),
    })
}

/// What the page reports about the shell in the smoke test.
#[derive(Serialize)]
struct ShellInfo {
    os: &'static str,
    arch: &'static str,
    tauri: &'static str,
    webview: Option<String>,
    debug: bool,
}

#[tauri::command]
fn shell_info() -> ShellInfo {
    ShellInfo {
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
        tauri: tauri::VERSION,
        webview: tauri::webview_version().ok(),
        debug: cfg!(debug_assertions),
    }
}

/// The smoke test has written its report: desktop apps exit with its result.
#[tauri::command]
fn smoke_done(app: AppHandle, ok: bool) {
    println!("smoke test {}", if ok { "passed" } else { "failed" });
    if cfg!(desktop) {
        app.exit(if ok { 0 } else { 1 });
    }
}

/// The JSON for `window.__jamcutEngine`, set before the page's own scripts run.
fn engine_script(engine: &EngineAddress) -> String {
    // JSON is a JavaScript expression; serializing a struct of strings and a bool cannot fail.
    format!(
        "window.__jamcutEngine = {};",
        serde_json::to_string(engine).unwrap_or_else(|_| "undefined".into())
    )
}

/// Starts the app (called by `main` on desktop and by the Android and iOS hosts).
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(preview::PreviewState::default())
        .invoke_handler(tauri::generate_handler![
            shell_info,
            smoke_done,
            preview::preview_start,
            preview::preview_area,
            preview::preview_play,
            preview::preview_status
        ])
        .setup(|app| {
            let mut window = WebviewWindowBuilder::new(app, "main", WebviewUrl::App("index.html".into()));
            if let Some(engine) = engine_from_env() {
                window = window.initialization_script(engine_script(&engine));
            }
            #[cfg(desktop)]
            {
                window = window
                    .title("JamCut Studio")
                    .inner_size(1280.0, 800.0)
                    .min_inner_size(960.0, 600.0);
            }
            window.build()?;
            Ok(())
        })
        .run(tauri::generate_context!())
        .unwrap_or_else(|e| {
            eprintln!("JamCut Studio could not start: {e}");
            std::process::exit(1);
        });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn engine_script_is_a_plain_assignment() {
        let s = engine_script(&EngineAddress {
            url: "http://127.0.0.1:4417".into(),
            token: "a\"b</script>".into(),
            smoke: true,
        });
        assert_eq!(
            s,
            r#"window.__jamcutEngine = {"url":"http://127.0.0.1:4417","token":"a\"b</script>","smoke":true};"#
        );
    }
}
