//! JamCut Studio on desktop; phones start the same app from `jamcut_studio_lib::run`.

// No console window behind the app on Windows release builds.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    jamcut_studio_lib::run();
}
