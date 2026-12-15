// OmniFrame desktop shell — native layer for the Tauri 2 build.
//
// The web editor (src/) is the product. This crate is the thin native shell
// that packages it as a desktop application and exposes the small set of
// OS-level capabilities the editor needs. Keep this layer minimal on purpose:
// anything that can run as portable web code lives in src/lib instead.

mod sidecar;
use serde::Serialize;
use sidecar::Assets;
#[cfg(not(dev))]
use tauri::Manager;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopInfo {
    /// Host operating system ("linux" | "macos" | "windows").
    pub os: &'static str,
    /// CPU architecture ("x86_64" | "aarch64" | ...).
    pub arch: &'static str,
    /// Desktop shell version (from Cargo.toml).
    pub app_version: &'static str,
    /// Whether the main window is currently fullscreen.
    pub fullscreen: bool,
}

/// Reports native environment info for the in-app "Desktop" badge.
#[tauri::command]
fn omniframe_desktop_info(window: tauri::Window) -> Result<DesktopInfo, String> {
    let fullscreen = window.is_fullscreen().map_err(|e| e.to_string())?;
    Ok(DesktopInfo {
        os: std::env::consts::OS,
        arch: std::env::consts::ARCH,
        app_version: env!("CARGO_PKG_VERSION"),
        fullscreen,
    })
}

/// Toggles the main window between windowed and fullscreen.
/// Returns the resulting fullscreen state.
#[tauri::command]
fn omniframe_toggle_fullscreen(window: tauri::Window) -> Result<bool, String> {
    let fullscreen = window.is_fullscreen().map_err(|e| e.to_string())?;
    window
        .set_fullscreen(!fullscreen)
        .map_err(|e| e.to_string())?;
    Ok(!fullscreen)
}

/// IPC round-trip health check for the desktop bridge (qa/desktop-e2e).
#[tauri::command]
fn omniframe_ping() -> &'static str {
    "pong"
}

fn assets(_app: &tauri::AppHandle) -> Result<Assets, String> {
    #[cfg(dev)]
    return Ok(Assets::checkout());
    #[cfg(not(dev))]
    _app.path()
        .resource_dir()
        .map(Assets::bundled)
        .map_err(|e| e.to_string())
}

// Run the blocking pipes off the UI thread. Return binary WAV bytes directly
// so the webview can hand the ArrayBuffer to decodeAudioData.
#[tauri::command]
async fn ai_denoise_wav(
    wav: Vec<u8>,
    strength: f64,
    app: tauri::AppHandle,
) -> Result<tauri::ipc::Response, String> {
    let assets = assets(&app)?;
    tauri::async_runtime::spawn_blocking(move || assets.denoise(&wav, strength))
        .await
        .map_err(|e| e.to_string())?
        .map(tauri::ipc::Response::new)
}

#[tauri::command]
async fn roto_segment(
    frame_png: Vec<u8>,
    model_file: String,
    app: tauri::AppHandle,
) -> Result<String, String> {
    let assets = assets(&app)?;
    tauri::async_runtime::spawn_blocking(move || assets.roto(&frame_png, &model_file))
        .await
        .map_err(|e| e.to_string())?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            omniframe_ping,
            omniframe_desktop_info,
            omniframe_toggle_fullscreen,
            ai_denoise_wav,
            roto_segment
        ])
        .run(tauri::generate_context!())
        .expect("error while running OmniFrame");
}
